package androidcompat

import (
	"encoding/json"
	"net/http"
	"testing"
)

func TestOrganizationsMapNativeShapes(t *testing.T) {
	var created Object
	org := Object{"id": testChatID, "name": "QA", "glyph_type": "LETTER", "glyph": "Q", "glyph_svg": nil,
		"glyph_color": "AUTO", "color_from": "#112233", "color_to": "#445566"}
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.Method + " " + r.URL.Path {
		case "GET /api/organizations":
			summary := Object{"members_count": 2, "owners_count": 1, "is_creator": true}
			for k, v := range org {
				summary[k] = v
			}
			_ = json.NewEncoder(w).Encode(Object{"price_stars": 500, "owner_price_stars": 100, "owner_limit": 5, "member_limit": 100,
				"organizations": []any{summary}, "membership": org})
		case "POST /api/organizations":
			_ = json.NewDecoder(r.Body).Decode(&created)
			_ = json.NewEncoder(w).Encode(org)
		case "POST /api/organizations/" + testChatID + "/members":
			_ = json.NewDecoder(r.Body).Decode(&created)
			_ = json.NewEncoder(w).Encode(Object{"id": testMessageID, "username": "b", "is_owner": false})
		case "GET /api/organizations/" + testChatID + "/card":
			_ = json.NewEncoder(w).Encode(Object{"organization": org, "owner": Object{"username": "a"}, "members_count": 2})
		default:
			t.Fatalf("unexpected %s %s", r.Method, r.URL.Path)
		}
	})
	overview := decodeData(t, request(s, http.MethodGet, "/api/organizations", "", false).Body.Bytes())
	if overview["priceStars"] != float64(500) || object(overview["membership"])["glyphType"] != "LETTER" ||
		object(array(overview["organizations"])[0])["isCreator"] != true {
		t.Fatalf("overview: %#v", overview)
	}
	request(s, http.MethodPost, "/api/organizations", `{"name":"QA","glyphType":"EMOJI","glyph":"🚀","colorFrom":"#000000","colorTo":"#ffffff","glyphColor":"WHITE"}`, true)
	if created["glyph_type"] != "EMOJI" || created["color_to"] != "#ffffff" || created["glyph_color"] != "WHITE" {
		t.Fatalf("draft: %#v", created)
	}
	request(s, http.MethodPost, "/api/organizations/"+testChatID+"/members", `{"username":"@b"}`, true)
	if created["username"] != "b" {
		t.Fatalf("member: %#v", created)
	}
	card := decodeData(t, request(s, http.MethodGet, "/api/organizations/"+testChatID+"/card", "", false).Body.Bytes())
	if card["membersCount"] != float64(2) || object(card["owner"])["username"] != "a" {
		t.Fatalf("card: %#v", card)
	}
	if response := request(s, http.MethodPatch, "/api/organizations/nope", `{}`, true); response.Code != http.StatusBadRequest {
		t.Fatal("bad id accepted")
	}
}
