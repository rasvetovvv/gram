package androidcompat

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
)

func TestReportsMapNativeTargetsAndReasons(t *testing.T) {
	var sent Object
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/reports" {
			t.Fatalf("unexpected %s", r.URL.Path)
		}
		_ = json.NewDecoder(r.Body).Decode(&sent)
		_ = json.NewEncoder(w).Encode(Object{"detail": "ok"})
	})
	cases := []struct{ body, kind, reason string }{
		{`{"targetType":"USER","targetId":"` + testChatID + `","reason":"Спам и реклама"}`, "user", "spam"},
		{`{"targetType":"Post","targetId":"` + testChatID + `","reason":"Мошенничество"}`, "post", "fraud"},
		{`{"targetType":"MESSAGE","targetId":"` + testChatID + `","reason":"Что-то своё"}`, "message", "other"},
	}
	for _, tc := range cases {
		if response := request(s, http.MethodPost, "/api/social/reports", tc.body, true); response.Code != http.StatusOK ||
			sent["target_type"] != tc.kind || sent["reason"] != tc.reason {
			t.Fatalf("%s -> %#v", tc.body, sent)
		}
	}
	if sent["comment"] != "Что-то своё" {
		t.Fatal("own words of an 'other' report were lost")
	}
	if response := request(s, http.MethodPost, "/api/social/reports", `{"targetType":"GIFT","targetId":"x","reason":"spam"}`, true); response.Code != http.StatusUnprocessableEntity {
		t.Fatal("unsupported report target pretended to be filed")
	}
}

func TestBestFriendsMuteAndUsernameCheck(t *testing.T) {
	calls := []string{}
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		calls = append(calls, r.Method+" "+r.URL.Path)
		switch {
		case strings.HasPrefix(r.URL.Path, "/api/users/by-id/"):
			_ = json.NewEncoder(w).Encode(Object{"username": "friend"})
		case r.URL.Path == "/api/usernames/check":
			_ = json.NewEncoder(w).Encode(Object{"status": "taken", "issue": "@x — это аккаунт пользователя"})
		case strings.HasSuffix(r.URL.Path, "/notification-mute"):
			_ = json.NewEncoder(w).Encode(Object{"muted": r.Method == http.MethodPut})
		default:
			_ = json.NewEncoder(w).Encode(Object{"usernames": []any{"friend"}})
		}
	})
	if response := request(s, http.MethodPost, "/api/account/best-friends/"+testChatID, `{}`, true); response.Code != http.StatusOK {
		t.Fatal(response.Body.String())
	}
	if response := request(s, http.MethodDelete, "/api/account/best-friends/friend", "", true); response.Code != http.StatusOK {
		t.Fatal(response.Body.String())
	}
	check := decodeData(t, request(s, http.MethodGet, "/api/account/username/check?value=x", "", false).Body.Bytes())
	if check["status"] != "taken" {
		t.Fatalf("check: %#v", check)
	}
	muted := decodeData(t, request(s, http.MethodPost, "/api/social/users/author/notification-mute", `{"muted":true}`, true).Body.Bytes())
	if muted["muted"] != true {
		t.Fatalf("mute: %#v", muted)
	}
	want := []string{"GET /api/users/by-id/" + testChatID, "PUT /api/users/me/best-friends/friend", "DELETE /api/users/me/best-friends/friend",
		"GET /api/usernames/check", "PUT /api/users/author/notification-mute"}
	if strings.Join(calls, ",") != strings.Join(want, ",") {
		t.Fatalf("calls: %#v", calls)
	}
}

func TestOnboardingKeepsAvatarAndFollowsChosenPeople(t *testing.T) {
	var profile Object
	followed := []string{}
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/api/users/me":
			_ = json.NewDecoder(r.Body).Decode(&profile)
			_ = json.NewEncoder(w).Encode(Object{"id": "me", "username": "me", "onboarding_complete": true})
		case strings.HasPrefix(r.URL.Path, "/api/users/by-id/"):
			_ = json.NewEncoder(w).Encode(Object{"username": "picked"})
		case strings.HasSuffix(r.URL.Path, "/follow"):
			followed = append(followed, r.URL.Path)
			_ = json.NewEncoder(w).Encode(Object{"requested": true})
		default:
			t.Fatalf("unexpected %s", r.URL.Path)
		}
	})
	body := `{"username":"me","displayName":"Me","interests":["music"],"avatarUrl":"https://imlarp.xyz/media/avatars/a.png","followUserIds":["` + testChatID + `","bad"]}`
	data := decodeData(t, request(s, http.MethodPost, "/api/account/onboarding", body, true).Body.Bytes())
	if profile["avatar_url"] != "/media/avatars/a.png" || len(followed) != 1 || followed[0] != "/api/users/picked/follow" || data["followsFailed"] != float64(1) {
		t.Fatalf("onboarding: %#v %#v %#v", profile, followed, data)
	}
}
