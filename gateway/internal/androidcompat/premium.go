package androidcompat

import (
	"math"
	"net/http"
	"time"
)

func renderPremiumStatus(entitlement, plan Object) Object {
	active := boolean(entitlement["active"])
	var days any
	if expires, err := time.Parse(time.RFC3339Nano, text(entitlement["expires_at"])); err == nil {
		remaining := time.Until(expires)
		active = active && remaining > 0
		if active {
			days = int64(math.Ceil(remaining.Hours() / 24))
		}
	} else {
		active = false
	}
	status := "NONE"
	if active {
		status = "ACTIVE"
	}
	return Object{"active": active, "isActive": active, "status": status, "expiresAt": entitlement["expires_at"],
		"daysRemaining": days, "price": plan["price_fiat"], "currency": plan["fiat_currency"],
		"periodDays": number(plan["period_days"]), "plan": entitlement["plan"], "source": entitlement["source"]}
}

func (s *Server) readPremiumStatus(w http.ResponseWriter, r *http.Request) {
	// The plan already contains the current entitlement and advertised terms.
	// One response keeps the status and price consistent without a second lookup.
	res, ok := s.call(w, r, http.MethodGet, "/api/premium/plan", nil)
	if ok {
		plan := object(res.data)
		s.wrap(w, http.StatusOK, Object{"status": renderPremiumStatus(object(plan["entitlement"]), plan)})
	}
}

func (s *Server) purchasePremiumStars(w http.ResponseWriter, r *http.Request) {
	plan, ok := s.call(w, r, http.MethodGet, "/api/premium/plan", nil)
	if !ok {
		return
	}
	r = withRefreshedCookies(r, plan.cookies)
	res, ok := s.call(w, r, http.MethodPost, "/api/premium/purchase", Object{"method": "stars"})
	if ok {
		s.wrap(w, http.StatusOK, Object{"ok": true, "status": renderPremiumStatus(object(res.data), object(plan.data))})
	}
}
