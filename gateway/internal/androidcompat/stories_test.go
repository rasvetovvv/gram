package androidcompat

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"
)

func TestNativeStoryPublishPreservesCompositionAndReturnsRealStory(t *testing.T) {
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/users/me/stories" || r.Method != "POST" {
			t.Fatal("wrong story write")
		}
		var payload Object
		_ = json.NewDecoder(r.Body).Decode(&payload)
		editor := object(payload["editor"])
		if payload["highlight"] != false || editor["visibility"] != "FOLLOWERS" || len(array(editor["layers"])) != 1 {
			t.Fatal("native composition lost")
		}
		if date, err := time.Parse(time.RFC3339, text(payload["expires_at"])); err != nil || time.Until(date) < 23*time.Hour {
			t.Fatal("missing story lifetime")
		}
		_ = json.NewEncoder(w).Encode(Object{"id": testChatID, "title": payload["title"], "media_url": "", "editor": editor})
	})
	response := request(s, "POST", "/api/social/stories", `{"type":"TEXT","text":"Hello","backgroundColor":"#284158","visibility":"FOLLOWERS","layers":[{"id":"sticker","type":"sticker","stickerType":"emoji","value":"🎁","x":0.4,"y":0.6}]}`, true)
	if response.Code != 200 || !strings.Contains(response.Body.String(), `"type":"TEXT"`) || !strings.Contains(response.Body.String(), `"value":"🎁"`) {
		t.Fatalf("publish: %s", response.Body.String())
	}
}

func TestStoriesTranslateGroupsMediaAndViewedState(t *testing.T) {
	author := Object{"id": testChatID, "username": "tester", "display_name": "Tester"}
	rows := []any{
		Object{"id": testMessageID, "title": "Photo", "author": author, "media_url": "/media/stories/fixture.png", "created_at": "2026-12-01T10:00:00Z", "seen": true, "views_count": 2},
		Object{"id": testChatID, "title": "Clip", "author": author, "media_url": "/media/stories/fixture.mp4", "created_at": "2026-12-02T10:00:00Z", "seen": false},
	}
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/stories/feed":
			_ = json.NewEncoder(w).Encode([]any{Object{"author": author, "stories": rows, "is_me": false}})
		case "/api/users/tester/stories":
			_ = json.NewEncoder(w).Encode(rows)
		default:
			t.Fatalf("unexpected upstream route %s", r.URL.Path)
		}
	})
	for _, route := range []string{"/api/social/stories", "/api/social/users/tester/stories"} {
		response := request(s, http.MethodGet, route, "", false)
		var envelope Object
		_ = json.Unmarshal(response.Body.Bytes(), &envelope)
		var group Object
		if route == "/api/social/stories" {
			group = object(array(object(envelope["data"])["stories"])[0])
		} else {
			group = object(object(envelope["data"])["stories"])
		}
		stories := array(group["stories"])
		if response.Code != 200 || len(stories) != 2 || group["latestCreatedAt"] != "2026-12-02T10:00:00Z" || group["hasUnviewed"] != true || object(group["author"])["verificationBadge"] != "NONE" {
			t.Fatalf("incorrect story group: %#v", group)
		}
		if object(stories[0])["type"] != "IMAGE" || object(stories[1])["type"] != "VIDEO" || object(stories[0])["mediaUrl"] != "https://imlarp.xyz/android-api/media/stories/fixture.png" || object(stories[1])["viewedByViewer"] != false {
			t.Fatalf("incorrect media/view state: %#v", stories)
		}
	}
}

func TestStoryViewsAndViewerPrivacyUseGRAMDecisions(t *testing.T) {
	views := 0
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/stories/" + testMessageID + "/view":
			if r.Method != http.MethodPost {
				t.Fatal("view must be a write")
			}
			views++
			_ = json.NewEncoder(w).Encode(Object{"detail": "seen"})
		case "/api/stories/" + testMessageID + "/viewers":
			w.WriteHeader(http.StatusForbidden)
			_ = json.NewEncoder(w).Encode(Object{"detail": "only the author"})
		case "/api/users/private/stories":
			w.WriteHeader(http.StatusForbidden)
			_ = json.NewEncoder(w).Encode(Object{"detail": "private account"})
		default:
			t.Fatalf("unexpected upstream route %s", r.URL.Path)
		}
	})
	if request(s, http.MethodPost, "/api/social/stories/"+testMessageID+"/view", "", false).Code != 403 || views != 0 {
		t.Fatal("view bypassed CSRF")
	}
	if request(s, http.MethodPost, "/api/social/stories/"+testMessageID+"/view", "", true).Code != 200 || views != 1 {
		t.Fatal("view not forwarded once")
	}
	if request(s, http.MethodGet, "/api/social/stories/"+testMessageID+"/viewers", "", false).Code != 403 {
		t.Fatal("viewer privacy bypassed")
	}
	if request(s, http.MethodGet, "/api/social/users/private/stories", "", false).Code != 403 {
		t.Fatal("private stories disclosed")
	}
	if request(s, http.MethodPost, "/api/social/stories/invalid/view", "", true).Code != 400 {
		t.Fatal("invalid story identifier accepted")
	}
}
