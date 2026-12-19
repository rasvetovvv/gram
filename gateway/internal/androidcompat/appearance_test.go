package androidcompat

import (
	"encoding/json"
	"net/http"
	"testing"
)

func TestWebsiteRedProfileKeepsActiveEntitlementAndNativeCoverPreset(t *testing.T) {
	s := testAdapter(t, func(http.ResponseWriter, *http.Request) { t.Fatal("unexpected upstream") })
	for _, active := range []bool{true, false} {
		profile := s.profile(Object{"is_premium": active, "profile_color": "red", "profile_layout": "telegram",
			"profile_tint": "none", "name_effect": "glow", "avatar_ring": "spin"})
		if object(profile["premiumStatus"])["isActive"] != active || profile["premium"] != active {
			t.Fatalf("entitlement disagrees with website: %#v", profile)
		}
		style, cover := object(profile["profileStyle"]), object(profile["profileCover"])
		if style["themeFrom"] != "#ff97a3" || style["themeTo"] != "#ff5468" || style["nameEffect"] != "NEON" ||
			style["frame"] != "ORBIT_SATELLITE" || cover["preset"] != "g-red" {
			t.Fatalf("red appearance lost in native mapping: style=%#v cover=%#v", style, cover)
		}
	}
	// An explicit uploaded cover still wins; ordinary uncoloured layouts have no synthetic cover.
	if object(s.profileCover(Object{"profile_color": "red", "profile_layout": "telegram", "cover_url": "/media/cover.png"}))["type"] != "image" ||
		s.profileCover(Object{"profile_color": "red", "profile_tint": "none", "profile_layout": "classic"}) != nil {
		t.Fatal("cover preferences were replaced")
	}
}

func TestNativeFullStyleSavePreservesWebsiteGlowAndDerivedColours(t *testing.T) {
	current := Object{"id": "fixture", "username": "test", "profile_color": "red", "name_effect": "glow", "avatar_ring": "spin"}
	writes := 0
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPatch {
			writes++
			var body Object
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
				t.Fatal(err)
			}
			if writes == 1 && (len(body) != 1 || body["bio"] != "Updated") {
				t.Fatalf("style changed while saving bio: %#v", body)
			}
		}
		_ = json.NewEncoder(w).Encode(current)
	})
	response := request(s, http.MethodPatch, "/api/account/profile", `{"bio":"Updated","profilePalette":"RED","profileStyle":{"nameEffect":"NEON","frame":"ORBIT_SATELLITE","themeFrom":"#ff97a3","themeTo":"#ff5468"}}`, true)
	if response.Code != http.StatusOK || writes != 1 {
		t.Fatalf("full style save rejected: %s", response.Body.String())
	}
	custom := request(s, http.MethodPatch, "/api/account/profile", `{"profileStyle":{"themeFrom":"#123456","themeTo":"#654321"}}`, true)
	if custom.Code != http.StatusOK || writes != 2 {
		t.Fatal("custom colours from the app were not stored")
	}
	bad := request(s, http.MethodPatch, "/api/account/profile", `{"profileStyle":{"themeFrom":"red","themeTo":"#654321"}}`, true)
	if bad.Code != http.StatusUnprocessableEntity || writes != 2 {
		t.Fatal("malformed colour reached a write")
	}
}

func TestNativeCatalogRoundTripsDecorationFramesAndCustomTheme(t *testing.T) {
	current := Object{"id": "fixture", "username": "test", "profile_color": "red"}
	var saved Object
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPatch {
			saved = Object{}
			_ = json.NewDecoder(r.Body).Decode(&saved)
			for key, value := range saved {
				current[key] = value
			}
		}
		_ = json.NewEncoder(w).Encode(current)
	})
	body := `{"profileStyle":{"decoration":"CAT_EARS","frame":"PIXEL_PULSE","effect":"LIGHT_SWEEP","cardTheme":"PLATE","font":"BAD_SCRIPT","themeFrom":"#AABBCC","themeTo":"#112233"}}`
	if response := request(s, http.MethodPatch, "/api/account/profile", body, true); response.Code != http.StatusOK {
		t.Fatal(response.Body.String())
	}
	want := Object{"profile_decoration": "cat_ears", "avatar_ring": "pixel_pulse", "profile_effect": "sweep",
		"card_pattern": "plate", "name_font": "bad_script", "theme_from": "#aabbcc", "theme_to": "#112233"}
	for key, value := range want {
		if saved[key] != value {
			t.Fatalf("%s=%v want %v (%#v)", key, saved[key], value, saved)
		}
	}
	style := renderProfileStyle(current)
	if style["decoration"] != "CAT_EARS" || style["frame"] != "PIXEL_PULSE" || style["themeFrom"] != "#aabbcc" {
		t.Fatalf("not read back: %#v", style)
	}
	// Picking the palette's own colours again clears the custom pair.
	if response := request(s, http.MethodPatch, "/api/account/profile", `{"profileStyle":{"themeFrom":"#ff97a3","themeTo":"#ff5468"}}`, true); response.Code != http.StatusOK ||
		current["theme_from"] != nil {
		t.Fatalf("palette colours did not clear the custom pair: %#v", current)
	}
}

func TestProfileLinksSaveReadReorderAndClear(t *testing.T) {
	current := Object{"id": "fixture", "username": "test"}
	writes := 0
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPatch {
			writes++
			var body Object
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
				t.Fatal(err)
			}
			if _, found := body["profile_links"]; !found {
				t.Fatal("links were silently discarded")
			}
			current["profile_links"] = body["profile_links"]
		}
		_ = json.NewEncoder(w).Encode(current)
	})
	for _, body := range []string{
		`{"links":[{"url":"https://imlarp.xyz/one","label":"First"},{"url":"https://imlarp.xyz/two","label":"Second"}]}`,
		`{"links":[{"url":"https://imlarp.xyz/two","label":"Renamed"},{"url":"https://imlarp.xyz/one","label":"First"}]}`,
		`{"links":[]}`,
		`{"links":null}`,
	} {
		response := request(s, http.MethodPatch, "/api/account/profile", body, true)
		if response.Code != http.StatusOK {
			t.Fatal(response.Body.String())
		}
		var expected, envelope Object
		_ = json.Unmarshal([]byte(body), &expected)
		_ = json.Unmarshal(response.Body.Bytes(), &envelope)
		want, got := array(expected["links"]), array(object(object(envelope["data"])["profile"])["links"])
		if len(want) != len(got) {
			t.Fatal("link count changed")
		}
		for i := range want {
			if object(want[i])["url"] != object(got[i])["url"] || object(want[i])["label"] != object(got[i])["label"] {
				t.Fatal("link title/order changed")
			}
		}
	}
	for _, body := range []string{`{"links":{}}`, `{"links":[null]}`, `{"links":[{"url":4}]}`, `{"links":[{"url":"https://imlarp.xyz","label":false}]}`} {
		if response := request(s, http.MethodPatch, "/api/account/profile", body, true); response.Code != http.StatusUnprocessableEntity {
			t.Fatal("malformed links accepted")
		}
	}
	if writes != 4 {
		t.Fatal("malformed input reached a write")
	}
}
