package androidcompat

import (
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestEveryVerifiedTierShowsTheWebsiteMark(t *testing.T) {
	for _, tier := range []any{"official", "creator", "signal", "founder", nil} {
		if got := verificationBadge(Object{"is_verified": true, "verification_tier": tier}); got != "VERIFIED" {
			t.Fatalf("tier %v=%q", tier, got)
		}
	}
	if got := verificationBadge(Object{"verification_tier": "official"}); got != "NONE" {
		t.Fatalf("unverified account got a check=%q", got)
	}
}

// The native form sends every field on every save; "" for an unset birthday used to fail the
// whole save (nickname included) with GRAM's 422.
func TestProfileSaveTreatsEmptyFieldsAsUnset(t *testing.T) {
	var sent Object
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPatch {
			_ = json.NewDecoder(r.Body).Decode(&sent)
		}
		_ = json.NewEncoder(w).Encode(Object{"id": "fixture", "username": "renamed"})
	})
	body := `{"username":"renamed","displayName":"Name","bio":"","birthDate":"","location":"","website":"","avatarUrl":"","coverUrl":""}`
	if response := request(s, http.MethodPatch, "/api/account/profile", body, true); response.Code != http.StatusOK {
		t.Fatal(response.Body.String())
	}
	for _, field := range []string{"birthday", "location", "website_url", "avatar_url", "cover_url"} {
		if value, found := sent[field]; !found || value != nil {
			t.Fatalf("%s=%#v, want null", field, value)
		}
	}
	if sent["username"] != "renamed" || sent["bio"] != "" {
		t.Fatalf("sent %#v", sent)
	}
	for date, want := range map[string]any{"2001-02-03": "2001-02-03", "2001-02-03T00:00:00Z": "2001-02-03"} {
		sent = nil
		if response := request(s, http.MethodPatch, "/api/account/profile", `{"birthDate":"`+date+`"}`, true); response.Code != http.StatusOK || sent["birthday"] != want {
			t.Fatalf("%s -> %#v", date, sent["birthday"])
		}
	}
	sent = nil
	response := request(s, http.MethodPatch, "/api/account/profile", `{"birthDate":"03.02.2001"}`, true)
	if response.Code != http.StatusUnprocessableEntity || sent != nil || !strings.Contains(response.Body.String(), "INVALID_BIRTHDAY") {
		t.Fatalf("invalid date: %d %s", response.Code, response.Body.String())
	}
}

func TestValidationMessageNamesTheField(t *testing.T) {
	detail := []any{Object{"loc": []any{"body", "birthday"}, "msg": "Input should be a valid date"}}
	if got := validationMessage(detail); got != "Проверьте поле «Дата рождения»: Input should be a valid date" {
		t.Fatal(got)
	}
	if got := validationMessage([]any{Object{"loc": []any{"body", "profile_links", 0, "url"}, "msg": "bad"}}); got != "Проверьте поле «Адрес ссылки»: bad" {
		t.Fatal(got)
	}
	if validationMessage("plain") != "" || validationMessage(nil) != "" {
		t.Fatal("non-list detail produced a message")
	}
}

func TestProfileLinksMatchTheWebsiteChips(t *testing.T) {
	links := profileLinks(Object{"telegram_url": "https://t.me/someone", "github_url": "https://github.com/someone",
		"profile_links": []any{Object{"url": "https://www.example.org/a", "title": ""}, Object{"url": "https://youtu.be/x", "title": ""},
			Object{"url": "https://imlarp.xyz", "title": "Site"}}})
	want := []string{"Telegram", "GitHub", "example.org", "YouTube", "Site"}
	if len(links) != len(want) {
		t.Fatalf("%#v", links)
	}
	for i, label := range want {
		if object(links[i])["label"] != label {
			t.Fatalf("%d: %#v", i, links[i])
		}
	}
}

func TestProfileLinksRoundTripKeepsWebsiteFields(t *testing.T) {
	current := Object{"id": "fixture", "username": "test", "telegram_url": "https://t.me/someone", "github_url": "https://github.com/someone",
		"profile_links": []any{Object{"url": "https://example.org", "title": ""}}}
	var sent Object
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPatch {
			sent = Object{}
			_ = json.NewDecoder(r.Body).Decode(&sent)
			for key, value := range sent {
				current[key] = value
			}
		}
		_ = json.NewEncoder(w).Encode(current)
	})
	save := func(links []any) {
		encoded, _ := json.Marshal(Object{"links": links})
		sent = nil
		if response := request(s, http.MethodPatch, "/api/account/profile", string(encoded), true); response.Code != http.StatusOK {
			t.Fatal(response.Body.String())
		}
	}
	// Unchanged form: everything stays where the website keeps it.
	save(profileLinks(current))
	stored := array(sent["profile_links"])
	if len(stored) != 1 || object(stored[0])["title"] != "" || current["telegram_url"] != "https://t.me/someone" || current["github_url"] != "https://github.com/someone" {
		t.Fatalf("unchanged save moved links: %#v", sent)
	}
	if _, cleared := sent["telegram_url"]; cleared {
		t.Fatal("unchanged save cleared Telegram")
	}
	// Removing the GitHub chip clears that field; a renamed link keeps its new title.
	save([]any{Object{"url": "https://t.me/someone", "label": "Telegram"}, Object{"url": "https://example.org", "label": "My site"}})
	if current["github_url"] != nil || current["telegram_url"] != "https://t.me/someone" {
		t.Fatalf("github not cleared: %#v", current)
	}
	if stored := array(current["profile_links"]); len(stored) != 1 || object(stored[0])["title"] != "My site" {
		t.Fatalf("rename lost: %#v", stored)
	}
}

func TestWebsiteRingsReachTheApp(t *testing.T) {
	s := testAdapter(t, func(http.ResponseWriter, *http.Request) { t.Fatal("unexpected upstream") })
	for ring, frame := range map[string]string{"rainbow": "frame_s0_rainbow", "gold": "frame_s0_gold", "laurel": "frame_s0_laurel"} {
		p := s.profile(Object{"id": "fixture", "username": "fixture", "avatar_ring": ring})
		if object(p["cosmetics"])["frame"] != frame || object(p["profileStyle"])["frame"] != "NONE" {
			t.Fatalf("%s: %#v %#v", ring, p["cosmetics"], p["profileStyle"])
		}
	}
	p := s.profile(Object{"id": "fixture", "username": "fixture", "avatar_ring": "dashed"})
	if _, found := p["cosmetics"]; found || object(p["profileStyle"])["frame"] != "DASHED" {
		t.Fatalf("dashed: %#v", p)
	}
	// A native save sends the rendered NONE back: the website's season ring stays.
	payload := Object{}
	ring := profileAppearance[4]
	if ring.gram != "avatar_ring" || !ring.apply(payload, Object{"avatar_ring": "laurel"}, "NONE") || len(payload) != 0 {
		t.Fatalf("laurel changed by an unchanged save: %#v", payload)
	}
	if !ring.apply(payload, Object{"avatar_ring": "laurel"}, "DASHED") || payload["avatar_ring"] != "dashed" {
		t.Fatalf("dashed not saved: %#v", payload)
	}
}

func TestWebsiteCardFramesReachTheApp(t *testing.T) {
	frame := profileAppearance[5]
	if frame.gram != "card_frame" {
		t.Fatal("card frame field moved")
	}
	for slug, native := range map[string]string{"gold": "GOLD", "blueprint": "BLUEPRINT", "winter": "FROST", "frost": "FROST"} {
		if got := frame.render(slug); got != native {
			t.Fatalf("%s rendered %s", slug, got)
		}
	}
	// The app shows winter as Frost: re-sending Frost keeps winter; choosing Gold saves gold.
	payload := Object{}
	if !frame.apply(payload, Object{"card_frame": "winter"}, "FROST") || len(payload) != 0 {
		t.Fatalf("winter changed by an unchanged save: %#v", payload)
	}
	if !frame.apply(payload, Object{"card_frame": "winter"}, "BLUEPRINT") || payload["card_frame"] != "blueprint" {
		t.Fatalf("blueprint not saved: %#v", payload)
	}
}

func TestWebsiteFlowIsThePaletteShimmer(t *testing.T) {
	effect := profileAppearance[1]
	if effect.gram != "name_effect" || effect.render("flow") != "SHIMMER" {
		t.Fatal("flow not shown as the palette shimmer")
	}
	payload := Object{}
	if !effect.apply(payload, Object{"name_effect": "flow"}, "SHIMMER") || len(payload) != 0 {
		t.Fatalf("flow changed by an unchanged save: %#v", payload)
	}
}

func TestEveryWebsiteNameMarkReachesTheApp(t *testing.T) {
	website := []string{"breeze", "messenger", "crown", "gem", "hundred", "alien", "heart", "snow", "mask", "skull", "flame",
		"bolt", "ghost", "trophy", "cat", "frog", "sigma", "nerd", "eye", "rocket", "money", "sparkles", "smile", "camera",
		"leaf", "airplane", "book", "dumbbell", "chef", "flask", "brain", "coin", "code", "gamepad", "music", "palette",
		"film", "paw", "coffee"}
	seen := map[string]bool{}
	for _, slug := range website {
		id := profileMarkIDs[slug]
		if id == "" || seen[id] {
			t.Fatalf("%s -> %q", slug, id)
		}
		seen[id] = true
	}
	_, marks, _ := profileBadges(Object{"name_marks": []any{"skull", "coin", "film"}})
	if len(marks) != 3 || marks[0] != "gram_skull" || marks[1] != "theme_crypto" || marks[2] != "gram_film" {
		t.Fatalf("%#v", marks)
	}
}

func TestOldShareLinksOpenTheWebsite(t *testing.T) {
	s := testAdapter(t, func(http.ResponseWriter, *http.Request) { t.Fatal("unexpected upstream") })
	for path, want := range map[string]string{
		"/u/rasvetovvv":                 "https://imlarp.xyz/u/rasvetovvv",
		"/android-api/u/some.one/":      "https://imlarp.xyz/u/some.one",
		"/post/11111111-1111-4111-8111": "https://imlarp.xyz/post/11111111-1111-4111-8111",
		"/dashboard/messages/join/AbC":  "https://imlarp.xyz/join/AbC",
		"/ch/news":                      "https://imlarp.xyz/chats",
		"/legal":                        "https://imlarp.xyz/terms",
	} {
		response := request(s, http.MethodGet, path, "", false)
		if response.Code != http.StatusFound || response.Header().Get("Location") != want {
			t.Fatalf("%s -> %d %q", path, response.Code, response.Header().Get("Location"))
		}
	}
	if s.sharedLink("/u/a/b") != "" || s.sharedLink("/api/users/me") != "" {
		t.Fatal("unrelated paths redirected")
	}
}

func TestPrivacyRulesUseTheAppsKeysAndSave(t *testing.T) {
	stored := map[string]Object{
		"LAST_SEEN": {"rule": "LAST_SEEN", "audience": "nobody", "allow": []any{Object{"id": "friend"}}, "deny": []any{}},
		"MESSAGES":  {"rule": "MESSAGES", "audience": "following", "allow": []any{}, "deny": []any{Object{"id": "pest"}}},
	}
	var put Object
	var putPath string
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPut {
			put, putPath = Object{}, r.URL.Path
			_ = json.NewDecoder(r.Body).Decode(&put)
			_ = json.NewEncoder(w).Encode(Object{"rule": strings.TrimPrefix(r.URL.Path, "/api/users/me/privacy/"), "audience": put["audience"],
				"allow": []any{}, "deny": []any{}})
			return
		}
		rules := []any{}
		for _, rule := range stored {
			rules = append(rules, rule)
		}
		_ = json.NewEncoder(w).Encode(Object{"rules": rules})
	})
	var envelope Object
	response := request(s, http.MethodGet, "/api/account/privacy/rules", "", false)
	_ = json.Unmarshal(response.Body.Bytes(), &envelope)
	got := map[string]Object{}
	for _, rule := range array(object(envelope["data"])["rules"]) {
		got[text(object(rule)["key"])] = object(rule)
	}
	if len(got) != 9 || got["LAST_SEEN"]["value"] != "NOBODY" || text(array(got["LAST_SEEN"]["allowUserIds"])[0]) != "friend" ||
		got["MESSAGES"]["value"] != "CONTACTS" || text(array(got["MESSAGES"]["disallowUserIds"])[0]) != "pest" || got["BIO"]["value"] != "EVERYBODY" {
		t.Fatalf("%#v", got)
	}
	response = request(s, http.MethodPut, "/api/account/privacy/rules", `{"key":"BIO","value":"CONTACTS","allowUserIds":["a"],"disallowUserIds":["b"]}`, true)
	if response.Code != http.StatusOK || putPath != "/api/users/me/privacy/BIO" || put["audience"] != "following" ||
		text(array(put["allow_ids"])[0]) != "a" || text(array(put["deny_ids"])[0]) != "b" {
		t.Fatalf("%d %s %#v", response.Code, putPath, put)
	}
	for _, body := range []string{`{"key":"PHONE_NUMBER","value":"NOBODY"}`, `{"key":"BIO","value":"SOME"}`, `{"key":"NOPE","value":"EVERYBODY"}`} {
		put = nil
		if response := request(s, http.MethodPut, "/api/account/privacy/rules", body, true); response.Code != http.StatusUnprocessableEntity || put != nil {
			t.Fatalf("%s accepted", body)
		}
	}
}

func TestContactsAreThePeopleOneFollows(t *testing.T) {
	var calls []string
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		calls = append(calls, r.Method+" "+r.URL.Path)
		switch r.URL.Path {
		case "/api/users/me":
			_ = json.NewEncoder(w).Encode(Object{"id": "me", "username": "owner"})
		case "/api/users/owner/following":
			_ = json.NewEncoder(w).Encode([]any{Object{"id": "a", "username": "alice", "display_name": "Alice"}, Object{"id": "b", "username": "bob"}})
		case "/api/users/owner/followers":
			_ = json.NewEncoder(w).Encode([]any{Object{"id": "a", "username": "alice"}})
		case "/api/users/by-id/11111111-1111-4111-8111-111111111111":
			_ = json.NewEncoder(w).Encode(Object{"id": "11111111-1111-4111-8111-111111111111", "username": "carol"})
		default:
			_ = json.NewEncoder(w).Encode(Object{"id": "c", "username": "carol", "ok": true})
		}
	})
	var envelope Object
	_ = json.Unmarshal(request(s, http.MethodGet, "/api/contacts", "", false).Body.Bytes(), &envelope)
	contacts := array(object(envelope["data"])["contacts"])
	if len(contacts) != 2 || object(contacts[0])["username"] != "alice" || object(contacts[0])["mutual"] != true || object(contacts[1])["mutual"] != false {
		t.Fatalf("%#v", envelope)
	}
	calls = nil
	if response := request(s, http.MethodPost, "/api/contacts", `{"userId":"11111111-1111-4111-8111-111111111111","firstName":"C"}`, true); response.Code != http.StatusOK {
		t.Fatal(response.Body.String())
	}
	if !strings.Contains(strings.Join(calls, ","), "POST /api/users/carol/follow") {
		t.Fatalf("%v", calls)
	}
	calls = nil
	if response := request(s, http.MethodDelete, "/api/contacts/11111111-1111-4111-8111-111111111111", "", true); response.Code != http.StatusOK ||
		!strings.Contains(strings.Join(calls, ","), "DELETE /api/users/carol/follow") {
		t.Fatalf("%d %v", response.Code, calls)
	}
	if response := request(s, http.MethodGet, "/api/contacts/resolve-phone?phone=1", "", false); response.Code != http.StatusNotFound {
		t.Fatal("phone lookup answered")
	}
	_ = json.Unmarshal(request(s, http.MethodPost, "/api/contacts/import", `{"contacts":[]}`, true).Body.Bytes(), &envelope)
	if object(envelope["data"])["imported"] != float64(0) {
		t.Fatalf("%#v", envelope)
	}
}

func TestVerificationRequestIsForwardedToGRAM(t *testing.T) {
	var seen []string
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		seen = append(seen, r.Method+" "+r.URL.Path)
		switch {
		case r.URL.Path == "/api/auth/me":
			_ = json.NewEncoder(w).Encode(Object{"id": "me"})
		case r.Method == http.MethodPost:
			if err := r.ParseMultipartForm(1 << 20); err != nil || r.FormValue("consent") != "true" || r.FormValue("badge") != "VERIFIED" {
				t.Fatalf("multipart not forwarded: %v", err)
			}
			if _, _, err := r.FormFile("video"); err != nil {
				t.Fatal("video missing")
			}
			_ = json.NewEncoder(w).Encode(Object{"verified": false, "request": Object{"status": "pending"}})
		default:
			_ = json.NewEncoder(w).Encode(Object{"verified": false, "request": nil})
		}
	})
	var envelope Object
	_ = json.Unmarshal(request(s, http.MethodGet, "/api/social/verification", "", false).Body.Bytes(), &envelope)
	if object(envelope["data"])["request"] != nil {
		t.Fatalf("%#v", envelope)
	}
	var body strings.Builder
	writer := multipart.NewWriter(&body)
	_ = writer.WriteField("consent", "true")
	_ = writer.WriteField("badge", "VERIFIED")
	part, _ := writer.CreateFormFile("video", "selfie.mp4")
	_, _ = part.Write([]byte("\x00\x00\x00\x18ftypisom"))
	_ = writer.Close()
	r := httptest.NewRequest(http.MethodPost, "/api/social/verification", strings.NewReader(body.String()))
	r.Header.Set("Content-Type", writer.FormDataContentType())
	r.AddCookie(&http.Cookie{Name: "csrf_token", Value: "x"})
	r.Header.Set("x-csrf-token", "x")
	response := httptest.NewRecorder()
	s.ServeHTTP(response, r)
	_ = json.Unmarshal(response.Body.Bytes(), &envelope)
	if response.Code != http.StatusOK || object(object(envelope["data"])["request"])["status"] != "PENDING" {
		t.Fatalf("%d %s %v", response.Code, response.Body.String(), seen)
	}
}
