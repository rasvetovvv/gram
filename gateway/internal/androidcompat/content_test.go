package androidcompat

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
)

func TestPostAuthorOwnershipComesFromTheViewerRights(t *testing.T) {
	s := testAdapter(t, func(http.ResponseWriter, *http.Request) { t.Fatal("unexpected upstream") })
	for _, own := range []bool{false, true} {
		post := s.post(Object{"id": testChatID, "content": "Post", "can_edit": own,
			"author": Object{"id": testMessageID, "username": "author", "display_name": "Author"}})
		if object(post["author"])["isViewer"] != own {
			t.Fatalf("own=%v author=%#v", own, post["author"])
		}
	}
}

func TestProfileUsesPreviewFieldTypes(t *testing.T) {
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/users/test" {
			t.Errorf("unexpected upstream path: %s", r.URL.Path)
		}
		_, _ = w.Write([]byte(`{"id":"fixture","username":"test","display_name":"Fixture","profile_views":18,"note":"Available","stars_balance":50,"can_view_content":false}`))
	})
	response := request(s, http.MethodGet, "/api/social/users/test", "", false)
	var envelope Object
	if err := json.Unmarshal(response.Body.Bytes(), &envelope); err != nil {
		t.Fatal(err)
	}
	profile := object(object(envelope["data"])["profile"])
	if response.Code != http.StatusOK || object(profile["profileViews"])["totalCount"] != float64(18) ||
		object(profile["note"])["text"] != "Available" || object(profile["wallet"])["stars"] != float64(50) ||
		profile["canViewContent"] != false || profile["verificationBadge"] != "NONE" {
		t.Fatalf("unexpected profile: %#v", profile)
	}
}

func TestFeedAndPublishShareThePostTranslation(t *testing.T) {
	const photo = "/media/posts/fixture.jpg"
	const post = `{"id":"post-fixture","content":"A GRAM post","author":{"id":"fixture","username":"test","display_name":"Fixture"},"image_urls":["` + photo + `"],"poll":{"options":[{"index":0,"text":"First","votes":1}],"my_choice":0,"total_votes":1}}`
	writes := 0
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/feed" {
			t.Errorf("unexpected upstream path: %s", r.URL.Path)
		}
		if r.Method == http.MethodGet {
			_, _ = w.Write([]byte("[" + post + "]"))
			return
		}
		writes++
		var payload Object
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			t.Error(err)
		}
		if payload["content"] != "A GRAM post" || array(payload["image_urls"])[0] != photo {
			t.Errorf("unexpected publish payload: %#v", payload)
		}
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(post))
	})
	previewPhoto := s.publicOrigin + s.cookiePath + photo
	feed := request(s, http.MethodGet, "/api/social/feed", "", false)
	publish := request(s, http.MethodPost, "/api/social/posts", `{"content":"A GRAM post","imageUrls":["`+previewPhoto+`"]}`, true)
	restricted := request(s, http.MethodPost, "/api/social/posts", `{"content":"Private","audience":"SUBSCRIBERS"}`, true)
	for _, response := range []string{feed.Body.String(), publish.Body.String()} {
		if !strings.Contains(response, previewPhoto) || !strings.Contains(response, `"votedOptionId":"0"`) || !strings.Contains(response, `"verificationBadge":"NONE"`) {
			t.Errorf("missing translated media or poll choice: %s", response)
		}
	}
	if feed.Code != http.StatusOK || publish.Code != http.StatusOK || restricted.Code != http.StatusUnprocessableEntity || writes != 1 {
		t.Fatalf("feed=%d publish=%d restricted=%d writes=%d", feed.Code, publish.Code, restricted.Code, writes)
	}
}

func TestProtectedMediaKeepsUpstreamAuthorization(t *testing.T) {
	hits := 0
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		hits++
		if r.URL.Path != "/media/posts/fixture.jpg" {
			t.Errorf("unexpected upstream path: %s", r.URL.Path)
		}
		cookie, err := r.Cookie("gram_access")
		if err != nil || cookie.Value != "access" {
			t.Error("GRAM access cookie was not forwarded")
		}
		w.Header().Set("Content-Type", "image/jpeg")
		_, _ = w.Write([]byte("fixture"))
	})
	response := request(s, http.MethodGet, "/android-api/media/posts/fixture.jpg", "", false)
	blocked := request(s, http.MethodGet, "/android-api/media/posts/../fixture.jpg", "", false)
	if response.Code != http.StatusOK || response.Body.String() != "fixture" ||
		response.Header().Get("Cache-Control") != "private, no-store" || blocked.Code != http.StatusNotFound || hits != 1 {
		t.Fatalf("media=%d blocked=%d hits=%d", response.Code, blocked.Code, hits)
	}
}

func TestPhotoPostMayOmitCaptionButEmptyPostDoesNotReachAPI(t *testing.T) {
	writes := 0
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		writes++
		var payload Object
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			t.Fatal(err)
		}
		if payload["content"] != "" || len(array(payload["image_urls"])) != 1 {
			t.Fatalf("media-only payload: %#v", payload)
		}
		_, _ = w.Write([]byte(`{"id":"photo-post","content":"","author":{"id":"fixture","username":"test"},"image_urls":["/media/posts/fixture.png"]}`))
	})
	photo := request(s, http.MethodPost, "/api/social/posts", `{"imageUrls":["https://gram.example/android-api/media/posts/fixture.png"]}`, true)
	if photo.Code != http.StatusOK {
		t.Fatalf("photo post failed: %s", photo.Body.String())
	}
	for _, body := range []string{`{}`, `{"content":" "}`, `{"imageUrls":[" "]}`, `{"videoUrl":" "}`} {
		empty := request(s, http.MethodPost, "/api/social/posts", body, true)
		if empty.Code != http.StatusUnprocessableEntity {
			t.Fatalf("empty post: status=%d", empty.Code)
		}
	}
	if writes != 1 {
		t.Fatalf("unexpected upstream writes: %d", writes)
	}
}

func TestAppearanceUpdatesPreserveWebsiteOnlyChoices(t *testing.T) {
	current := Object{"id": "fixture", "username": "test", "display_name": "Fixture",
		"profile_color": "violet", "name_font": "pixel", "card_frame": "winter", "profile_effect": "snow"}
	var saved Object
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/users/me" && r.URL.Path != "/api/users/test" {
			t.Errorf("unexpected upstream path: %s", r.URL.Path)
		}
		if r.Method == http.MethodPatch {
			if err := json.NewDecoder(r.Body).Decode(&saved); err != nil {
				t.Error(err)
			}
			for key, value := range saved {
				current[key] = value
			}
		}
		_ = json.NewEncoder(w).Encode(current)
	})
	response := request(s, http.MethodPatch, "/api/account/profile", `{"profilePalette":"GOLD","profileStyle":{"font":"DEFAULT","cardFrame":"NONE","effect":"STARFIELD","trail":"SAKURA","nameplate":"PLATE"}}`, true)
	if response.Code != http.StatusOK || len(saved) != 5 || saved["profile_color"] != "gold" || saved["name_font"] != "default" ||
		saved["profile_effect"] != "stars" || saved["profile_trail"] != "petals" || saved["name_plate"] != "plate" {
		t.Fatalf("unexpected write: status=%d fields=%#v", response.Code, saved)
	}
	if current["name_font"] != "default" || current["card_frame"] != "winter" {
		t.Fatal("an explicit app face was not stored, or a fallback replaced a website-only frame")
	}
	profile := request(s, http.MethodGet, "/api/social/users/test", "", false)
	if !strings.Contains(profile.Body.String(), `"profilePalette":"GOLD"`) ||
		!strings.Contains(profile.Body.String(), `"effect":"STARFIELD"`) {
		t.Fatalf("appearance did not round-trip: %s", profile.Body.String())
	}
	onest := request(s, http.MethodPatch, "/api/account/profile", `{"profileStyle":{"font":"ONEST"}}`, true)
	if onest.Code != http.StatusOK || current["name_font"] != "onest" {
		t.Fatalf("native face not stored: status=%d font=%v", onest.Code, current["name_font"])
	}
	unknown := request(s, http.MethodPatch, "/api/account/profile", `{"profileStyle":{"font":"FUTURE_FACE"}}`, true)
	if unknown.Code != http.StatusUnprocessableEntity {
		t.Fatalf("unknown appearance status=%d", unknown.Code)
	}
}
