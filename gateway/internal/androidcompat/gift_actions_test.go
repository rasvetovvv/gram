package androidcompat

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
)

func TestGiftActionsUseExistingGRAMOwnershipAndLedgerOperations(t *testing.T) {
	cases := []struct{ action, method, body, upstreamMethod, upstreamPath, expected string }{
		{"pin", "POST", `{"isPinned":true}`, "POST", "/pin", `{}`},
		{"pin", "POST", `{"isPinned":false}`, "DELETE", "/pin", `{}`},
		{"visibility", "POST", `{"hidden":true}`, "PATCH", "/visibility", `{"hidden":true}`},
		// Native H2 (d.smali) serialises the price as starsAmount.
		{"sell", "POST", `{"starsAmount":500}`, "PUT", "/listing", `{"price_stars":500}`},
		{"sell", "POST", `{"priceStars":450}`, "PUT", "/listing", `{"price_stars":450}`},
		{"sell", "DELETE", `{}`, "PUT", "/listing", `{"price_stars":null}`},
		{"transfer", "POST", `{"toUsername":"receiver"}`, "POST", "/transfer", `{"to_username":"receiver"}`},
		{"upgrade", "POST", `{"keepOriginalDetails":false}`, "POST", "/upgrade", `{"keep_original_details":false}`},
	}
	for _, tc := range cases {
		t.Run(tc.action+tc.body, func(t *testing.T) {
			writes := 0
			s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path == "/api/stars/wallet" && r.Method == "GET" {
					_, _ = w.Write([]byte(`{"balance":275}`))
					return
				}
				writes++
				if r.Method != tc.upstreamMethod || r.URL.Path != "/api/gifts/"+testChatID+tc.upstreamPath {
					t.Errorf("unexpected operation %s %s", r.Method, r.URL.Path)
				}
				actual := Object{}
				if r.Body != nil && r.ContentLength != 0 {
					_ = json.NewDecoder(r.Body).Decode(&actual)
				}
				var expected Object
				_ = json.Unmarshal([]byte(tc.expected), &expected)
				a, _ := json.Marshal(actual)
				b, _ := json.Marshal(expected)
				if string(a) != string(b) {
					t.Errorf("payload=%s want=%s", a, b)
				}
				_, _ = w.Write([]byte(`{"id":"` + testChatID + `","design_slug":"plush-pepe","upgrade_price_stars":25}`))
			})
			response := request(s, tc.method, "/api/social/gifts/"+testChatID+"/"+tc.action, tc.body, true)
			if response.Code != http.StatusOK || writes != 1 {
				t.Fatalf("status=%d writes=%d %s", response.Code, writes, response.Body.String())
			}
			if tc.action == "upgrade" {
				var envelope Object
				_ = json.Unmarshal(response.Body.Bytes(), &envelope)
				data := object(envelope["data"])
				if data["starsBalance"] != float64(275) || data["cost"] != float64(25) {
					t.Fatal("upgrade did not return the authoritative wallet balance")
				}
			}
		})
	}
}

// CE-001: price_stars=null withdraws a listing in GRAM, so a sale request without a
// usable price must be refused before the API rather than unlisting with success.
func TestGiftSaleWithoutValidPriceNeverReachesTheListing(t *testing.T) {
	s := testAdapter(t, func(http.ResponseWriter, *http.Request) { t.Fatal("invalid sale reached the API") })
	for _, body := range []string{`{}`, `{"starsAmount":null}`, `{"starsAmount":0}`, `{"starsAmount":-5}`,
		`{"starsAmount":1.5}`, `{"starsAmount":"500"}`} {
		response := request(s, http.MethodPost, "/api/social/gifts/"+testChatID+"/sell", body, true)
		if response.Code != http.StatusBadRequest {
			t.Fatalf("%s: status=%d", body, response.Code)
		}
	}
}

func TestGiftUpgradePreviewUsesTheActualCatalogWithoutSpending(t *testing.T) {
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "GET" {
			t.Fatal("preview attempted a write")
		}
		switch r.URL.Path {
		case "/api/gifts/" + testChatID:
			_, _ = w.Write([]byte(`{"id":"` + testChatID + `","design_slug":"plush-pepe","can_upgrade":true,"upgraded":false,"is_owned_by_me":true}`))
		case "/api/gifts/catalog/plush-pepe":
			_, _ = w.Write([]byte(`{"upgrade_price_stars":75,"models":[{"name":"Steel Frog"}],"symbols":[{"name":"Police Badge"}],"backdrops":[{"name":"Blue","center":"#aabbcc","edge":"#112233"}]}`))
		default:
			t.Fatalf("unexpected upstream %s", r.URL.Path)
		}
	})
	response := request(s, "GET", "/api/social/gifts/"+testChatID+"/upgrade", "", false)
	var envelope Object
	_ = json.Unmarshal(response.Body.Bytes(), &envelope)
	data := object(envelope["data"])
	models, patterns, backdrops := array(data["models"]), array(data["patterns"]), array(data["backdrops"])
	if response.Code != 200 || data["cost"] != float64(75) || len(models) != 1 || len(patterns) != 1 || len(backdrops) != 1 {
		t.Fatalf("incorrect preview: %s", response.Body.String())
	}
	if !strings.HasSuffix(text(object(models[0])["modelLottieUrl"]), "/plush-pepe/steel-frog?ext=tgs") || object(backdrops[0])["centerColor"] != "#aabbcc" {
		t.Fatal("catalog art or colors were lost")
	}
}

func TestGiftMutationPreservesUpstreamRefusal(t *testing.T) {
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/gifts/"+testChatID+"/upgrade" {
			t.Fatal("failed upgrade must not read or write another operation")
		}
		w.WriteHeader(http.StatusForbidden)
		_, _ = w.Write([]byte(`{"detail":"Вы не владеете этим подарком"}`))
	})
	response := request(s, "POST", "/api/social/gifts/"+testChatID+"/upgrade", `{}`, true)
	if response.Code != http.StatusForbidden {
		t.Fatalf("refusal was hidden: %d", response.Code)
	}
}
