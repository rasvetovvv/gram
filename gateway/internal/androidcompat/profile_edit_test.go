package androidcompat

import (
	"encoding/json"
	"net/http"
	"testing"
)

// profileStore answers GET/PATCH /api/users/me and records every write body.
func profileStore(t *testing.T, current Object, writes *[]Object) *Server {
	return testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/users/me" {
			t.Fatalf("unexpected upstream %s", r.URL.Path)
		}
		if r.Method == http.MethodPatch {
			var body Object
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
				t.Fatal(err)
			}
			*writes = append(*writes, body)
			for key, value := range body {
				current[key] = value
			}
		}
		_ = json.NewEncoder(w).Encode(current)
	})
}

func savedProfile(t *testing.T, s *Server, body string) (int, Object) {
	response := request(s, http.MethodPatch, "/api/account/profile", body, true)
	var envelope Object
	_ = json.Unmarshal(response.Body.Bytes(), &envelope)
	return response.Code, object(object(envelope["data"])["profile"])
}

func TestProfileMusicRoundTripsAndClears(t *testing.T) {
	current := Object{"id": "fixture", "username": "test"}
	writes := []Object{}
	s := profileStore(t, current, &writes)
	code, profile := savedProfile(t, s, `{"profileMusic":{"title":"Song","artist":"Band","audioUrl":"https://imlarp.xyz/media/songs/a.mp3"}}`)
	music := object(profile["profileMusic"])
	if code != http.StatusOK || current["profile_song_url"] != "https://imlarp.xyz/media/songs/a.mp3" || music["title"] != "Song" ||
		music["artist"] != "Band" || music["audioUrl"] != "https://imlarp.xyz/media/songs/a.mp3" {
		t.Fatalf("music not saved/read back: %d %#v %#v", code, current, music)
	}
	// The native form re-sends the profile on every save: an unchanged song is not rewritten.
	if code, _ = savedProfile(t, s, `{"bio":"x","profileMusic":{"title":"Song","artist":"Band","audioUrl":"https://imlarp.xyz/media/songs/a.mp3"}}`); code != http.StatusOK || len(writes) != 2 {
		t.Fatal("unchanged music save failed")
	}
	if _, rewritten := writes[1]["profile_song_url"]; rewritten {
		t.Fatal("unchanged song was rewritten")
	}
	if code, profile = savedProfile(t, s, `{"profileMusic":null}`); code != http.StatusOK || profile["profileMusic"] != nil || current["profile_song_url"] != nil {
		t.Fatalf("music not cleared: %#v", current)
	}
	for _, body := range []string{`{"profileMusic":{"title":"","audioUrl":"https://x.y/a.mp3"}}`, `{"profileMusic":{"title":"T"}}`,
		`{"profileMusic":{"title":"T","embedUrl":"https://tiktok.com/embed/1","externalUrl":"https://tiktok.com/1"}}`, `{"profileMusic":"song"}`} {
		if code, _ = savedProfile(t, s, body); code != http.StatusUnprocessableEntity {
			t.Fatalf("%s accepted", body)
		}
	}
	if len(writes) != 3 {
		t.Fatal("invalid music reached a write")
	}
}

func TestSelfBadgesSaveKeepsMarksPreviewCannotShow(t *testing.T) {
	// "custom_mark" has no native equivalent: Preview never sees it, so saving must keep it.
	current := Object{"id": "fixture", "username": "test", "name_marks": []any{"crown", "custom_mark"}}
	writes := []Object{}
	s := profileStore(t, current, &writes)
	if code, _ := savedProfile(t, s, `{"selfBadges":["meme_best"]}`); code != http.StatusOK || len(writes) != 0 {
		t.Fatal("unchanged badges were rewritten")
	}
	code, profile := savedProfile(t, s, `{"selfBadges":["meme_alien","meme_best"]}`)
	marks := array(current["name_marks"])
	if code != http.StatusOK || len(marks) != 3 || marks[0] != "alien" || marks[1] != "crown" || marks[2] != "custom_mark" {
		t.Fatalf("badges not saved in order: %#v", marks)
	}
	if shown := array(profile["selfBadges"]); len(shown) != 2 || shown[0] != "meme_alien" {
		t.Fatalf("badges not read back: %#v", shown)
	}
	if code, _ = savedProfile(t, s, `{"selfBadges":["unknown_badge"]}`); code != http.StatusUnprocessableEntity {
		t.Fatal("unknown native badge silently dropped")
	}
}

func TestProfileCoverImageSaveAndPaletteCoverIsNotRewritten(t *testing.T) {
	current := Object{"id": "fixture", "username": "test", "profile_color": "red", "profile_layout": "telegram"}
	writes := []Object{}
	s := profileStore(t, current, &writes)
	// Re-sending the palette-derived cover (what native K serialises) changes nothing.
	if code, _ := savedProfile(t, s, `{"bio":"b","profileCover":{"type":"gradient","preset":"g-red"}}`); code != http.StatusOK || len(writes) != 1 {
		t.Fatal("unchanged palette cover blocked a bio save")
	}
	if _, touched := writes[0]["cover_url"]; touched {
		t.Fatal("palette cover rewrote cover_url")
	}
	if code, _ := savedProfile(t, s, `{"profileCover":null}`); code != http.StatusUnprocessableEntity {
		t.Fatal("removing a palette cover must explain itself, not pretend")
	}
	code, profile := savedProfile(t, s, `{"profileCover":{"type":"image","url":"https://imlarp.xyz/media/covers/c.png"}}`)
	if code != http.StatusOK || current["cover_url"] != "/media/covers/c.png" || object(profile["profileCover"])["type"] != "image" {
		t.Fatalf("image cover not saved: %#v", current)
	}
	if code, _ = savedProfile(t, s, `{"profileCover":null}`); code != http.StatusOK || current["cover_url"] != nil {
		t.Fatal("uploaded cover not removed")
	}
	before := len(writes)
	for _, body := range []string{`{"profileCover":{"type":"gift","gift":"x","patternUrl":"https://x.y/p.png"}}`,
		`{"profileCover":{"type":"gradient","preset":"g-blue"}}`} {
		if code, _ = savedProfile(t, s, body); code != http.StatusUnprocessableEntity {
			t.Fatalf("%s silently accepted", body)
		}
	}
	if len(writes) != before {
		t.Fatal("unsupported cover reached a write")
	}
}
