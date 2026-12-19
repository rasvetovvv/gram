package androidcompat

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
)

func decodeData(t *testing.T, body []byte) Object {
	t.Helper()
	var envelope Object
	if err := json.Unmarshal(body, &envelope); err != nil {
		t.Fatal(err)
	}
	return object(envelope["data"])
}

func TestFriendsSummaryAndListUseRealMutualFollows(t *testing.T) {
	friend := func(id, name string, online bool) Object {
		return Object{"id": id, "username": name, "display_name": strings.ToUpper(name), "is_online": online}
	}
	owner := []any{friend("1", "anna", true), friend("2", "boris", false), friend("3", "vera", false)}
	viewer := []any{friend("2", "boris", false), friend("9", "zoe", true)}
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/users/owner/friends":
			_ = json.NewEncoder(w).Encode(Object{"total": 3, "online": 1, "items": owner})
		case "/api/users/viewer/friends":
			_ = json.NewEncoder(w).Encode(Object{"total": 2, "online": 1, "items": viewer})
		case "/api/users/me":
			_ = json.NewEncoder(w).Encode(Object{"username": "viewer"})
		case "/api/users/owner/friends/extra":
			_ = json.NewEncoder(w).Encode(Object{"best_count": 0, "max_best": 0, "we_are_best": true, "best": []any{}})
		default:
			t.Fatalf("unexpected %s", r.URL.Path)
		}
	})
	summary := decodeData(t, request(s, http.MethodGet, "/api/social/users/owner/friends?view=summary", "", false).Body.Bytes())
	if summary["isOwner"] != false || summary["total"] != float64(3) || object(summary["mutual"])["count"] != float64(1) ||
		object(summary["online"])["count"] != float64(1) || len(array(summary["grid"])) != 3 || summary["weAreBest"] != true {
		t.Fatalf("summary: %#v", summary)
	}
	list := decodeData(t, request(s, http.MethodGet, "/api/social/users/owner/friends?view=list&filter=all&q=VER&offset=0", "", false).Body.Bytes())
	if people := array(list["people"]); len(people) != 1 || object(people[0])["username"] != "vera" || list["nextOffset"] != nil {
		t.Fatalf("search: %#v", list)
	}
	mutual := decodeData(t, request(s, http.MethodGet, "/api/social/users/owner/friends?view=list&filter=mutual", "", false).Body.Bytes())
	if people := array(mutual["people"]); len(people) != 1 || object(people[0])["username"] != "boris" {
		t.Fatalf("mutual: %#v", mutual)
	}
}

func TestProfileVisitorsOnlyForOwnerAndHiddenVisitorsUnnamed(t *testing.T) {
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/users/me":
			_ = json.NewEncoder(w).Encode(Object{"username": "owner"})
		case "/api/users/me/profile-views":
			_ = json.NewEncoder(w).Encode([]any{Object{"user": Object{"id": "v1", "username": "seen"}, "viewed_at": "2026-12-05T10:00:00Z"},
				Object{"user": nil, "viewed_at": "2026-12-05T09:00:00Z"}})
		default:
			t.Fatalf("unexpected %s", r.URL.Path)
		}
	})
	if response := request(s, http.MethodGet, "/api/social/users/someone/profile-views?limit=50", "", false); response.Code != http.StatusForbidden {
		t.Fatal("visitors of another profile were served")
	}
	users := array(decodeData(t, request(s, http.MethodGet, "/api/social/users/owner/profile-views?limit=50", "", false).Body.Bytes())["users"])
	if len(users) != 1 || object(users[0])["username"] != "seen" || object(users[0])["viewedAt"] == nil {
		t.Fatalf("visitors: %#v", users)
	}
}

func TestAccountSecurityMapsToGramOperations(t *testing.T) {
	calls := []string{}
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		var body Object
		_ = json.NewDecoder(r.Body).Decode(&body)
		calls = append(calls, r.Method+" "+r.URL.Path)
		switch r.Method + " " + r.URL.Path {
		case "POST /api/auth/password":
			if body["current_password"] != "old" || body["new_password"] != "new-password" {
				t.Fatalf("password body %#v", body)
			}
		case "DELETE /api/users/me":
			if body["password"] != "secret" {
				t.Fatalf("delete body %#v", body)
			}
		case "GET /api/auth/sessions":
			_ = json.NewEncoder(w).Encode([]any{Object{"id": testChatID, "user_agent": "GRAM-Android-Compatibility/0.1", "current": true}})
			return
		}
		_ = json.NewEncoder(w).Encode(Object{"detail": "ok"})
	})
	for _, tc := range []struct{ method, path, body string }{
		{http.MethodPost, "/api/account/password", `{"currentPassword":"old","newPassword":"new-password"}`},
		{http.MethodPost, "/api/account/delete", `{"password":"secret"}`},
		{http.MethodPost, "/api/account/sessions/revoke", `{"sessionId":"` + testMessageID + `"}`},
		{http.MethodPost, "/api/account/sessions/revoke-others", `{}`},
	} {
		if response := request(s, tc.method, tc.path, tc.body, true); response.Code != http.StatusOK {
			t.Fatalf("%s: %s", tc.path, response.Body.String())
		}
	}
	want := []string{"POST /api/auth/password", "GET /api/users/me", "DELETE /api/users/me", "DELETE /api/auth/sessions/" + testMessageID, "DELETE /api/auth/sessions"}
	if strings.Join(calls, ",") != strings.Join(want, ",") {
		t.Fatalf("calls: %#v", calls)
	}
	sessions := array(decodeData(t, request(s, http.MethodGet, "/api/account/sessions", "", false).Body.Bytes())["sessions"])
	if len(sessions) != 1 || object(sessions[0])["platform"] != "GRAM Preview (Android)" || object(sessions[0])["current"] != true {
		t.Fatalf("sessions: %#v", sessions)
	}
	before := len(calls)
	for _, path := range []string{"/api/account/two-factor/setup", "/api/account/two-factor/enable", "/api/account/two-factor/disable"} {
		method := http.MethodPost
		if strings.HasSuffix(path, "setup") {
			method = http.MethodGet
		}
		if response := request(s, method, path, `{"code":"123456","password":"x"}`, method != http.MethodGet); response.Code != http.StatusConflict {
			t.Fatalf("%s pretended to work: %d", path, response.Code)
		}
	}
	if bad := request(s, http.MethodPost, "/api/account/sessions/revoke", `{"sessionId":"x"}`, true); bad.Code != http.StatusBadRequest || len(calls) != before {
		t.Fatal("invalid session id or 2FA reached the API")
	}
}

func TestWrongPasswordOnDeleteNeverRefreshesOrRetries(t *testing.T) {
	calls := []string{}
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		calls = append(calls, r.Method+" "+r.URL.Path)
		if r.Method == http.MethodDelete {
			w.WriteHeader(http.StatusUnauthorized)
			_ = json.NewEncoder(w).Encode(Object{"detail": "Пароль неверный"})
			return
		}
		_ = json.NewEncoder(w).Encode(Object{"id": "me"})
	})
	response := request(s, http.MethodPost, "/api/account/delete", `{"password":"wrong"}`, true)
	if response.Code != http.StatusUnauthorized || strings.Join(calls, ",") != "GET /api/users/me,DELETE /api/users/me" {
		t.Fatalf("status=%d calls=%#v", response.Code, calls)
	}
}

func TestNotificationPreferencesAndEmojiStatus(t *testing.T) {
	var patched, extras Object
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/users/me/preferences" {
			if r.Method == http.MethodPatch {
				_ = json.NewDecoder(r.Body).Decode(&extras)
			}
			_ = json.NewEncoder(w).Encode(Object{"notification_extras": Object{"sound": false}})
			return
		}
		if r.Method == http.MethodPatch {
			_ = json.NewDecoder(r.Body).Decode(&patched)
		}
		_ = json.NewEncoder(w).Encode(Object{"notify_likes": false, "notify_follows": true, "status_emoji": "🔥"})
	})
	prefs := object(decodeData(t, request(s, http.MethodGet, "/api/social/notifications/preferences", "", false).Body.Bytes())["preferences"])
	if prefs["likes"] != false || prefs["follows"] != true || prefs["sound"] != false {
		t.Fatalf("preferences: %#v", prefs)
	}
	if response := request(s, http.MethodPatch, "/api/social/notifications/preferences", `{"comments":false}`, true); response.Code != http.StatusOK || patched["notify_comments"] != false {
		t.Fatalf("preference not saved: %#v", patched)
	}
	if response := request(s, http.MethodPatch, "/api/social/notifications/preferences", `{"mentions":false}`, true); response.Code != http.StatusOK ||
		object(extras["notification_extras"])["mentions"] != false {
		t.Fatalf("native-only preference not stored: %#v", extras)
	}
	if response := request(s, http.MethodPatch, "/api/social/notifications/preferences", `{"likes":"yes"}`, true); response.Code != http.StatusBadRequest {
		t.Fatal("non-boolean preference accepted")
	}
	if response := request(s, http.MethodPost, "/api/account/emoji-status", `{"emoji":"🔥"}`, true); response.Code != http.StatusOK || patched["status_emoji"] != "🔥" {
		t.Fatalf("emoji not saved: %#v", patched)
	}
}

func TestNotificationsUseNativeTypesNullActorCursorAndGlobalUnread(t *testing.T) {
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/notifications/unread-count":
			_ = json.NewEncoder(w).Encode(Object{"unread_count": 73})
		case "/api/notifications/page":
			if r.URL.Query().Get("cursor") != "2026-12-05T10:00:00+00:00|n0" {
				t.Fatalf("cursor lost: %s", r.URL.RawQuery)
			}
			_ = json.NewEncoder(w).Encode(Object{"items": []any{
				Object{"id": "n1", "kind": "follow_request", "actor": Object{"id": "u", "username": "a"}, "entity_id": "u"},
				Object{"id": "n2", "kind": "system", "actor": nil, "is_read": true},
			}, "next_cursor": "next"})
		default:
			t.Fatalf("unexpected %s", r.URL.Path)
		}
	})
	data := decodeData(t, request(s, http.MethodGet, "/api/social/notifications?cursor=2026-12-05T10%3A00%3A00%2B00%3A00%7Cn0", "", false).Body.Bytes())
	rows := array(data["notifications"])
	info := object(data["pageInfo"])
	if object(rows[0])["type"] != "FOLLOW_REQUEST" || object(rows[0])["entityType"] != "USER" || object(rows[1])["actor"] != nil ||
		data["unreadCount"] != float64(73) || info["hasMore"] != true || info["nextCursor"] != "next" {
		t.Fatalf("notifications: %#v", data)
	}
}

func TestPrivacyPreferencesSaveAndOwnProfileCarriesSettings(t *testing.T) {
	var prefs Object
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/users/me/settings":
			_ = json.NewEncoder(w).Encode(Object{"ghost_read": true, "who_can_message": "following", "who_can_add_to_groups": "nobody", "private_account": true, "show_online": false})
		case "/api/users/me":
			_ = json.NewEncoder(w).Encode(Object{"id": "me", "username": "me", "is_me": true})
		case "/api/users/me/preferences":
			if r.Method == http.MethodPatch {
				_ = json.NewDecoder(r.Body).Decode(&prefs)
			}
			_ = json.NewEncoder(w).Encode(Object{"screenshot_alerts": true, "language": "uk"})
		default:
			t.Fatalf("unexpected %s", r.URL.Path)
		}
	})
	if response := request(s, http.MethodPatch, "/api/account/privacy", `{"screenshotAlertEnabled":true,"language":"UK"}`, true); response.Code != http.StatusOK ||
		prefs["screenshot_alerts"] != true || prefs["language"] != "uk" {
		t.Fatalf("privacy preferences not saved: %#v", prefs)
	}
	profile := object(decodeData(t, request(s, http.MethodGet, "/api/social/users/me", "", false).Body.Bytes())["profile"])
	if profile["hideReadTime"] != true || profile["messagePolicy"] != "FOLLOWING" || profile["groupInvitePolicy"] != "NOBODY" || profile["isPrivate"] != true ||
		profile["screenshotAlertEnabled"] != true || profile["language"] != "uk" {
		t.Fatalf("own privacy not returned: %#v", profile)
	}
}
