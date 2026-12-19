package androidcompat

import (
	"encoding/json"
	"net/http"
	"testing"
	"time"
)

func TestPremiumStatusUsesActualEntitlementAndPlanTerms(t *testing.T) {
	for _, test := range []struct {
		name        string
		entitlement Object
		active      bool
	}{
		{"none", nil, false},
		{"inactive", Object{"active": false, "expires_at": time.Now().Add(48 * time.Hour).UTC().Format(time.RFC3339)}, false},
		{"expired", Object{"active": true, "expires_at": time.Now().Add(-time.Hour).UTC().Format(time.RFC3339)}, false},
		{"malformed", Object{"active": true, "expires_at": "not-a-date"}, false},
		{"active", Object{"active": true, "expires_at": time.Now().Add(47 * time.Hour).UTC().Format(time.RFC3339)}, true},
	} {
		t.Run(test.name, func(t *testing.T) {
			s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path != "/api/premium/plan" {
					t.Errorf("unexpected lookup: %s", r.URL.Path)
				}
				_ = json.NewEncoder(w).Encode(Object{"entitlement": test.entitlement, "price_fiat": 149.5, "fiat_currency": "UAH", "period_days": 30})
			})
			response := request(s, http.MethodGet, "/api/premium/status", "", false)
			var envelope Object
			if err := json.Unmarshal(response.Body.Bytes(), &envelope); err != nil {
				t.Fatal(err)
			}
			status := object(object(envelope["data"])["status"])
			if response.Code != http.StatusOK || status["isActive"] != test.active || status["price"] != 149.5 || status["currency"] != "UAH" || status["periodDays"] != float64(30) {
				t.Fatalf("wrong premium terms/status: %#v", status)
			}
			if test.active && (status["status"] != "ACTIVE" || status["daysRemaining"] != float64(2)) {
				t.Fatalf("wrong active expiry: %#v", status)
			}
		})
	}
}

func TestPremiumPurchaseReturnsNativeStatusWithPlanTerms(t *testing.T) {
	purchases := 0
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/premium/plan":
			_ = json.NewEncoder(w).Encode(Object{"price_fiat": 149.5, "fiat_currency": "UAH", "period_days": 30})
		case "/api/premium/purchase":
			if r.Method != http.MethodPost {
				t.Error("purchase method changed")
			}
			purchases++
			var payload Object
			_ = json.NewDecoder(r.Body).Decode(&payload)
			if payload["method"] != "stars" {
				t.Error("wrong purchase method")
			}
			_ = json.NewEncoder(w).Encode(Object{"active": true, "expires_at": time.Now().Add(30 * 24 * time.Hour).UTC().Format(time.RFC3339)})
		default:
			t.Errorf("unexpected route: %s", r.URL.Path)
		}
	})
	response := request(s, http.MethodPost, "/api/premium/stars", `{}`, true)
	var envelope Object
	_ = json.Unmarshal(response.Body.Bytes(), &envelope)
	data := object(envelope["data"])
	status := object(data["status"])
	if response.Code != 200 || purchases != 1 || data["ok"] != true || status["isActive"] != true || status["price"] != 149.5 {
		t.Fatalf("incorrect purchase status: %s", response.Body.String())
	}
}
