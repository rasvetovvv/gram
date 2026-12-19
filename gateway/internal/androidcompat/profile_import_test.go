package androidcompat

import (
	"encoding/json"
	"net/http"
	"net/url"
	"testing"
)

func TestProfileImportsShowcaseLayoutAndBadgeIDs(t *testing.T) {
	const profileJSON = `{
		"id":"fixture","username":"test","display_name":"Fixture","is_verified":true,"profile_tint":"card","profile_color":"red",
		"badges":[{"slug":"maker","points":50},{"slug":"sponsor","points":75,"visible_in_profile":false}],
		"name_marks":["heart","code"],"profile_links":[{"url":"https://imlarp.xyz","title":"GRAM"}],
		"cover_gifts":[{"id":"gift","slug":"plush-pepe-10","name":"Plush Pepe","upgraded":true,"model_name":"Bavaria","serial_number":10}],
		"name_gift":{"id":"gift","slug":"plush-pepe-10","name":"Plush Pepe","upgraded":true,"model_name":"Bavaria","serial_number":10},
		"stickers":[{"gift":{"id":"gift","slug":"plush-pepe-10"},"x":0.2,"y":0.35,"scale":1.4,"rotation":-12}]
	}`
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/users/test" {
			t.Errorf("unexpected upstream path: %s", r.URL.Path)
		}
		_, _ = w.Write([]byte(profileJSON))
	})
	response := request(s, http.MethodGet, "/api/social/users/test", "", false)
	var envelope Object
	if err := json.Unmarshal(response.Body.Bytes(), &envelope); err != nil {
		t.Fatal(err)
	}
	profile := object(object(envelope["data"])["profile"])
	showcase := array(profile["giftShowcase"])
	layout := object(object(profile["giftCoverLayout"])["gift"])
	wantImage := s.giftPreviewPNG(s.publicOrigin + "/api/gifts/art/model/plush-pepe/bavaria?ext=png&size=128")
	if len(showcase) != 1 || object(showcase[0])["modelPngUrl"] != wantImage ||
		object(profile["statusGift"])["modelPngUrl"] != wantImage || layout["x"] != 0.2 || layout["s"] != 1.4 {
		t.Fatalf("showcase=%#v layout=%#v", showcase, layout)
	}
	badges, marks := array(profile["badges"]), array(profile["selfBadges"])
	if len(badges) != 1 || badges[0] != "official_developer" || len(marks) != 2 || marks[0] != "meme_kind" || marks[1] != "gram_code" ||
		profile["verificationBadge"] != "VERIFIED" || profile["badgePoints"] != float64(50) {
		t.Fatalf("incorrect badge translation: %#v %#v", badges, marks)
	}
	cover := object(profile["profileCover"])
	if cover["type"] != "gradient" || cover["gradientTo"] != "#ff5468" {
		t.Fatalf("incorrect cover: %#v", cover)
	}
}

func TestGiftPagesAndDetailsRespectVisibilityAndUseGRAMPictures(t *testing.T) {
	const visible = `{"id":"` + testChatID + `","slug":"plush-pepe-10","design_slug":"plush-pepe","name":"Plush Pepe","serial_number":10,"upgraded":true,"model":"Bavaria","symbol":"Police Badge","is_pinned":true,"is_listed":true,"edition_size":100,"rarity":"legendary"}`
	const hidden = `{"id":"` + testMessageID + `","slug":"plush-pepe-11","name":"Hidden gift","hidden_in_profile":true}`
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/gifts":
			if r.URL.Query().Get("owner") != "test" {
				t.Error("profile collection must request a specific owner")
			}
			_, _ = w.Write([]byte("[" + visible + "," + hidden + "]"))
		case "/api/gifts/" + testChatID:
			_, _ = w.Write([]byte(visible))
		case "/api/gifts/" + testMessageID:
			_, _ = w.Write([]byte(hidden))
		default:
			t.Errorf("unexpected upstream path: %s", r.URL.Path)
		}
	})
	read := func(path string) (int, Object) {
		response := request(s, http.MethodGet, path, "", false)
		var envelope Object
		if err := json.Unmarshal(response.Body.Bytes(), &envelope); err != nil {
			t.Fatal(err)
		}
		return response.Code, object(envelope["data"])
	}
	_, first := read("/api/social/users/test/gifts?page=0&limit=1")
	_, next := read("/api/social/users/test/gifts?page=1&limit=1")
	detailStatus, detail := read("/api/social/gifts/" + testChatID)
	hiddenStatus, _ := read("/api/social/gifts/" + testMessageID)
	if len(array(first["gifts"])) != 1 || first["page"] != float64(0) || first["hasMore"] != false ||
		len(array(next["gifts"])) != 0 || hiddenStatus != http.StatusNotFound || detailStatus != http.StatusOK {
		t.Fatalf("wrong visibility or pagination: first=%#v next=%#v detail=%d hidden=%d", first, next, detailStatus, hiddenStatus)
	}
	gift := object(detail["gift"])
	if gift["isPinned"] != true || gift["isOnSale"] != true ||
		gift["modelLottieUrl"] != s.publicOrigin+"/api/gifts/art/model/plush-pepe/bavaria?ext=tgs" || gift["patternImageUrl"] !=
		s.publicOrigin+"/api/gifts/art/symbol/plush-pepe/police-badge?ext=png&size=64" {
		t.Fatalf("incorrect gift detail: %#v", gift)
	}
}

func TestPlainGiftSuppliesOriginalAnimation(t *testing.T) {
	s := testAdapter(t, func(http.ResponseWriter, *http.Request) { t.Fatal("unexpected upstream request") })
	gift := s.gift(Object{"id": "plain", "design_slug": "plush-pepe", "upgraded": false})
	if gift["modelLottieUrl"] != s.publicOrigin+"/api/gifts/art/original/plush-pepe?ext=tgs" ||
		gift["modelPngUrl"] != s.publicOrigin+"/api/gifts/art/original/plush-pepe?ext=png&size=128" || gift["isUpgraded"] != false {
		t.Fatalf("ordinary gift has no original artwork: %#v", gift)
	}
}

func TestProfileStatusGiftFollowsWebPriorityWithoutReadingPrivateCollections(t *testing.T) {
	tests := []struct {
		name           string
		fields         string
		expected       any
		wantCollection bool
	}{
		{"selected", `"name_gift":{"id":"selected"},"featured_gift":{"id":"featured"},"can_view_content":true`, "selected", false},
		{"featured", `"featured_gift":{"id":"featured"},"can_view_content":true`, "featured", false},
		{"ranked", `"can_view_content":true`, "ranked", true},
		{"private", `"can_view_content":false`, nil, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			collection := false
			s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
				switch r.URL.Path {
				case "/api/users/test":
					_, _ = w.Write([]byte(`{"id":"fixture","username":"test","display_name":"Fixture",` + tt.fields + "}"))
				case "/api/gifts":
					collection = true
					if r.URL.Query().Get("owner") != "test" {
						t.Error("asked for another collection")
					}
					_, _ = w.Write([]byte(`[
						{"id":"hidden","rarity":"mythic","hidden_in_profile":true},
						{"id":"common","rarity":"rare","value_stars":10000},
						{"id":"later","rarity":"legendary","value_stars":100,"serial_number":14},
						{"id":"ranked","rarity":"legendary","value_stars":100,"serial_number":12},
						{"id":"cheaper","rarity":"legendary","value_stars":99,"serial_number":1}]`))
				default:
					t.Errorf("unexpected upstream path: %s", r.URL.Path)
				}
			})
			response := request(s, http.MethodGet, "/api/social/users/test", "", false)
			var envelope Object
			if err := json.Unmarshal(response.Body.Bytes(), &envelope); err != nil {
				t.Fatal(err)
			}
			profile := object(object(envelope["data"])["profile"])
			if response.Code != http.StatusOK || object(profile["statusGift"])["id"] != tt.expected ||
				collection != tt.wantCollection {
				t.Fatalf("unexpected status gift: %#v collection=%v", profile["statusGift"], collection)
			}
		})
	}
}

func TestToggleStatusGiftWritesTheGRAMNameSlot(t *testing.T) {
	var selected any
	var writes int
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/users/me":
			_ = json.NewEncoder(w).Encode(Object{"name_gift": Object{"id": selected}})
		case "/api/gifts/" + testChatID:
			_ = json.NewEncoder(w).Encode(Object{"is_owned_by_me": true})
		case "/api/users/me/showcase":
			var payload Object
			if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
				t.Error(err)
			}
			writes++
			selected = payload["name_gift_id"]
			_ = json.NewEncoder(w).Encode(Object{"name_gift": Object{"id": selected}})
		default:
			t.Errorf("unexpected upstream path: %s", r.URL.Path)
		}
	})
	for _, expected := range []bool{true, false} {
		response := request(s, http.MethodPost, "/api/social/gifts/"+testChatID+"/status", "", true)
		var envelope Object
		if err := json.Unmarshal(response.Body.Bytes(), &envelope); err != nil {
			t.Fatal(err)
		}
		if response.Code != http.StatusOK || object(envelope["data"])["isStatusGift"] != expected {
			t.Fatalf("status=%d body=%s", response.Code, response.Body.String())
		}
	}
	if writes != 2 || selected != nil {
		t.Fatalf("writes=%d selected=%v", writes, selected)
	}
}

func TestGiftImageRouteServesOnlyPublicGRAMArtwork(t *testing.T) {
	const source = "/api/gifts/art/model/plush-pepe/bavaria?ext=png&size=256"
	hits := 0
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		hits++
		if r.URL.RequestURI() != source || r.Header.Get("Cookie") != "" {
			t.Errorf("unexpected upstream artwork request: %s", r.URL.RequestURI())
		}
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("Cache-Control", "public, max-age=604800, immutable")
		_, _ = w.Write([]byte("image bytes"))
	})
	address := s.giftPreviewPNG(s.publicOrigin + source).(string)
	u, err := url.Parse(address)
	if err != nil {
		t.Fatal(err)
	}
	got := request(s, http.MethodGet, u.RequestURI(), "", false)
	if got.Code != http.StatusOK || got.Body.String() != "image bytes" ||
		got.Header().Get("Content-Type") != "image/png" || got.Header().Get("Cache-Control") == "" {
		t.Fatalf("unexpected artwork response: %d %v", got.Code, got.Header())
	}
	optimized := request(s, http.MethodGet, "/_next/image?url="+url.QueryEscape(address), "", false)
	if optimized.Code != http.StatusOK || optimized.Body.String() != "image bytes" {
		t.Fatalf("optimizer did not recognize the static URL: %d", optimized.Code)
	}
	for _, invalid := range []string{"https://example.invalid" + source, "/media/posts/private.png",
		"/api/gifts/art/model/plush-pepe/../bavaria", "/api/gifts/art/model/plush-pepe/bavaria?ext=tgs"} {
		result := request(s, http.MethodGet, "/_next/image?url="+url.QueryEscape(invalid), "", false)
		if result.Code != http.StatusNotFound {
			t.Errorf("%s status=%d", invalid, result.Code)
		}
	}
	if hits != 2 {
		t.Fatalf("unexpected upstream request count: %d", hits)
	}
}
