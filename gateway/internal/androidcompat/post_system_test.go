package androidcompat

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"testing"
)

func TestPostSystemContractsAndToggles(t *testing.T) {
	pinned, muted := false, false
	var forwarded Object
	comment := Object{"id": testMessageID, "post_id": testChatID, "content": "Comment",
		"author":         Object{"id": folderA, "username": "fixture", "display_name": "Fixture", "is_verified": true, "verification_tier": "official"},
		"post_author_id": folderA, "can_edit": true, "can_delete": true, "parent_id": nil, "reply_to_display_name": nil,
		"created_at": "2026-12-05T10:00:00Z", "edited_at": nil, "likes_count": 1, "replies_count": 0}
	draft := Object{"id": folderB, "content": "Draft", "image_urls": []any{"/media/posts/private.png"}, "sensitive": true,
		"poll_duration_days": 3, "poll_options": []any{"One", "Two"}, "updated_at": "2026-12-05T10:00:00Z"}
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost || r.Method == http.MethodPatch {
			_ = json.NewDecoder(r.Body).Decode(&forwarded)
		}
		switch r.Method + " " + r.URL.Path {
		case "GET /api/feed/" + testChatID:
			http.SetCookie(w, &http.Cookie{Name: "gram_access", Value: "fresh-read-cookie"})
			_ = json.NewEncoder(w).Encode(Object{"id": testChatID, "is_pinned": pinned, "is_muted": muted})
		case "POST /api/feed/" + testChatID + "/pin", "DELETE /api/feed/" + testChatID + "/pin":
			cookie, _ := r.Cookie("gram_access")
			if cookie == nil || cookie.Value != "fresh-read-cookie" {
				t.Fatal("read cookie was not carried into pin mutation")
			}
			pinned = r.Method == http.MethodPost
			_ = json.NewEncoder(w).Encode(Object{"is_pinned": pinned})
		case "POST /api/feed/" + testChatID + "/mute", "DELETE /api/feed/" + testChatID + "/mute":
			muted = r.Method == http.MethodPost
			_ = json.NewEncoder(w).Encode(Object{"detail": "ok"})
		case "GET /api/feed/" + testChatID + "/comments/page", "GET /api/comments/" + testMessageID + "/replies":
			_ = json.NewEncoder(w).Encode(Object{"comments": []any{comment}, "limit": 2, "has_more": true, "next_cursor": "next"})
		case "POST /api/feed/" + testChatID + "/comments/native", "PATCH /api/comments/" + testMessageID:
			_ = json.NewEncoder(w).Encode(comment)
		case "DELETE /api/comments/" + testMessageID, "POST /api/comments/" + testMessageID + "/like":
			_ = json.NewEncoder(w).Encode(Object{"detail": "ok"})
		case "GET /api/feed/drafts":
			_ = json.NewEncoder(w).Encode([]any{draft})
		case "POST /api/feed/drafts", "PATCH /api/feed/drafts/" + folderB:
			_ = json.NewEncoder(w).Encode(draft)
		case "DELETE /api/feed/drafts/" + folderB:
			_ = json.NewEncoder(w).Encode(Object{"detail": "ok"})
		case "GET /api/feed/bookmarks":
			_ = json.NewEncoder(w).Encode([]any{})
		default:
			t.Fatalf("unexpected %s %s", r.Method, r.URL.Path)
		}
	})
	fixtures := map[string]Object{}
	for _, expected := range []bool{true, false} {
		fixtures["PinnedPayload"] = decodeData(t, request(s, http.MethodPost, "/api/social/posts/"+testChatID+"/pin", "", true).Body.Bytes())
		if fixtures["PinnedPayload"]["pinned"] != expected {
			t.Fatalf("pin did not toggle: %#v", fixtures["PinnedPayload"])
		}
		fixtures["MutedPayload"] = decodeData(t, request(s, http.MethodPost, "/api/social/posts/"+testChatID+"/mute-notifications", "", true).Body.Bytes())
		if fixtures["MutedPayload"]["muted"] != expected {
			t.Fatalf("mute did not toggle: %#v", fixtures["MutedPayload"])
		}
	}
	fixtures["CommentsPayload"] = decodeData(t, request(s, http.MethodGet, "/api/social/posts/"+testChatID+"/comments?sort=old&limit=2", "", false).Body.Bytes())
	row := object(array(fixtures["CommentsPayload"]["comments"])[0])
	if row["canDelete"] != true || row["isAuthorOfPost"] != true || object(row["author"])["isViewer"] != true || object(fixtures["CommentsPayload"]["pageInfo"])["hasMore"] != true {
		t.Fatalf("comment rights/pagination: %#v", fixtures["CommentsPayload"])
	}
	fixtures["SingleCommentPayload"] = decodeData(t, request(s, http.MethodPost, "/api/social/posts/"+testChatID+"/comments", `{"content":"Reply","replyToId":"`+testMessageID+`"}`, true).Body.Bytes())
	if forwarded["parent_id"] != testMessageID {
		t.Fatal("reply parent lost")
	}
	request(s, http.MethodGet, "/api/social/comments/"+testMessageID+"/replies?cursor=x", "", false)
	request(s, http.MethodPatch, "/api/social/comments/"+testMessageID, `{"content":"Edited"}`, true)
	request(s, http.MethodPost, "/api/social/comments/"+testMessageID+"/like", "", true)
	request(s, http.MethodDelete, "/api/social/comments/"+testMessageID, "", true)
	fixtures["PostDraftListPayload"] = decodeData(t, request(s, http.MethodGet, "/api/social/drafts", "", false).Body.Bytes())
	fixtures["PostDraftEnvelope"] = decodeData(t, request(s, http.MethodPost, "/api/social/drafts", `{"content":"Draft","imageUrls":[],"audience":"EVERYONE","isNsfw":true,"poll":{"options":["One","Two"],"durationDays":3}}`, true).Body.Bytes())
	if forwarded["poll_duration_days"] != float64(3) || forwarded["sensitive"] != true || len(array(forwarded["poll_options"])) != 2 {
		t.Fatal("draft NSFW/poll lost")
	}
	for _, draft := range []Object{object(fixtures["PostDraftEnvelope"]["draft"]), object(array(fixtures["PostDraftListPayload"]["drafts"])[0])} {
		if object(draft["poll"])["durationDays"] != float64(3) {
			t.Fatalf("invalid poll duration: %#v", draft)
		}
	}
	legacy := s.nativeDraft(Object{"poll_options": []any{"A", "B"}})
	if object(legacy["poll"])["durationDays"] != 1 {
		t.Fatal("legacy draft needs the native default, not null")
	}
	request(s, http.MethodPatch, "/api/social/drafts/"+folderB, `{"content":"Updated"}`, true)
	request(s, http.MethodDelete, "/api/social/drafts/"+folderB, "", true)
	fixtures["BookmarksPayload"] = decodeData(t, request(s, http.MethodGet, "/api/social/bookmarks", "", false).Body.Bytes())
	if out := os.Getenv("GRAM_PROBE_OUT"); out != "" {
		for name, value := range fixtures {
			encoded, err := json.Marshal(value)
			if err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(out, name+".json"), encoded, 0o600); err != nil {
				t.Fatal(err)
			}
		}
	}
}

func TestPostViewersSuppressionAndVoting(t *testing.T) {
	const target = "/api/feed/" + testChatID
	const native = "/api/social/posts/" + testChatID
	var scopes []string
	const expires = "2026-12-10T10:00:00Z"
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.Method + " " + r.URL.Path {
		case "GET " + target + "/viewers":
			if r.URL.Query().Get("limit") != "100" {
				t.Error("limit lost")
			}
			_ = json.NewEncoder(w).Encode([]any{Object{"id": folderA, "username": "viewer", "display_name": "Viewer", "is_following": true}})
			return
		case "POST " + target + "/not-interested":
			scopes = append(scopes, r.URL.Query().Get("scope"))
			_ = json.NewEncoder(w).Encode(Object{"detail": "hidden"})
			return
		case "POST /api/feed":
			var body Object
			_ = json.NewDecoder(r.Body).Decode(&body)
			if body["client_post_id"] != "stable" || body["poll_duration_days"] != float64(7) || len(array(body["poll_options"])) != 2 {
				t.Errorf("publish body %#v", body)
			}
		case "PATCH " + target:
			var body Object
			_ = json.NewDecoder(r.Body).Decode(&body)
			if body["content"] != "" || body["preserve_link"] != true {
				t.Errorf("caption edit %#v", body)
			}
		case "POST " + target + "/poll/0":
		default:
			t.Errorf("unexpected %s %s", r.Method, r.URL)
		}
		_ = json.NewEncoder(w).Encode(Object{"id": testChatID, "content": "Question", "poll": Object{"my_choice": 0, "expires_at": expires, "is_expired": true}})
	})
	viewers := decodeData(t, request(s, http.MethodGet, native+"/viewers?limit=100", "", false).Body.Bytes())
	if object(array(viewers["users"])[0])["isFollowing"] != true {
		t.Fatal("viewer relation lost")
	}
	for _, scope := range []string{"post", "author", "invalid"} {
		resp := request(s, http.MethodPost, native+"/not-interested", `{"scope":"`+scope+`"}`, true)
		if (resp.Code == 200) != (scope != "invalid") {
			t.Errorf("scope %s: %d", scope, resp.Code)
		}
	}
	if len(scopes) != 2 || scopes[0] != "post" || scopes[1] != "author" {
		t.Errorf("scopes %v", scopes)
	}
	created := request(s, http.MethodPost, "/api/social/posts", `{"content":"Question","clientPostId":"stable","poll":{"durationDays":7,"options":["a","b"]}}`, true)
	if created.Code != 200 {
		t.Fatal(created.Body.String())
	}
	if request(s, http.MethodPatch, native, `{"content":""}`, true).Code != 200 {
		t.Fatal("caption edit rejected")
	}
	vote := decodeData(t, request(s, http.MethodPost, native+"/poll", `{"optionId":"0"}`, true).Body.Bytes())
	poll := object(object(vote["post"])["poll"])
	if poll["expiresAt"] != expires || poll["isExpired"] != true || poll["votedOptionId"] != "0" {
		t.Fatalf("poll %#v", poll)
	}
	if request(s, http.MethodPost, native+"/poll", `{"optionId":"4"}`, true).Code != 422 {
		t.Fatal("invalid option accepted")
	}
}

func TestPostShareUsesNativeKindsAndReturnsDeliveryCount(t *testing.T) {
	const target = "/api/feed/" + testChatID + "/share"
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.Method + " " + r.URL.Path {
		case "GET /api/feed/share-targets":
			if r.URL.Query().Get("q") != "name & group" {
				t.Error("query lost")
			}
			_ = json.NewEncoder(w).Encode(Object{
				"conversations": []any{Object{"id": folderA, "kind": "conversation", "title": "Team", "is_group": true}},
				"people":        []any{Object{"id": folderB, "kind": "user", "title": "Someone", "username": "someone"}},
				"channels":      []any{Object{"id": testMessageID, "kind": "channel", "title": "News"}},
			})
		case "POST " + target:
			var body Object
			_ = json.NewDecoder(r.Body).Decode(&body)
			if text(body["comment"]) != "Look" || len(array(body["targets"])) != 3 {
				t.Errorf("share payload lost")
			}
			_ = json.NewEncoder(w).Encode(Object{"sent": 2, "replayed": false})
		default:
			t.Errorf("unexpected route %s", r.URL.Path)
		}
	})
	targets := decodeData(t, request(s, http.MethodGet, "/api/social/share-targets?q=name%20%26%20group", "", false).Body.Bytes())
	list := []any{}
	for key, kind := range map[string]string{"conversations": "conversation", "channels": "channel", "people": "user"} {
		row := object(array(targets[key])[0])
		if row["kind"] != kind || row["isGroup"] != (kind == "conversation") {
			t.Errorf("bad target %#v", row)
		}
		list = append(list, Object{"kind": kind, "id": row["id"]})
	}
	body, _ := json.Marshal(Object{"targets": list, "comment": "Look"})
	shared := decodeData(t, request(s, http.MethodPost, "/api/social/posts/"+testChatID+"/share", string(body), true).Body.Bytes())
	if shared["sent"] != float64(2) {
		t.Errorf("upstream delivery count lost: %#v", shared)
	}
	if out := os.Getenv("GRAM_PROBE_OUT"); out != "" {
		for name, v := range map[string]Object{"SharePostPayload": shared, "ShareTargetsEnvelope": targets} {
			data, _ := json.Marshal(v)
			if err := os.WriteFile(filepath.Join(out, name+".json"), data, 0o600); err != nil {
				t.Fatal(err)
			}
		}
	}
}
