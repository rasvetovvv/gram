package androidcompat

import (
	"net/http"
	"net/url"
	"strings"
)

func (s *Server) presenceRoute(w http.ResponseWriter, r *http.Request, path string) bool {
	if path == "/api/social/presence/heartbeat" && r.Method == http.MethodPost {
		// Authenticated GRAM requests maintain last-seen and respect show_online.
		if _, ok := s.call(w, r, http.MethodGet, "/api/auth/me", nil); ok {
			s.wrap(w, http.StatusOK, Object{"ok": true})
		}
		return true
	}
	if path != "/api/social/presence" || r.Method != http.MethodGet {
		return false
	}
	ids := strings.Split(r.URL.Query().Get("ids"), ",")
	if len(ids) > 100 {
		s.fail(w, http.StatusBadRequest, "INVALID_REQUEST", "Не больше 100 пользователей")
		return true
	}
	for _, id := range ids {
		if !identifier.MatchString(id) {
			s.fail(w, http.StatusBadRequest, "INVALID_REQUEST", "Некорректный пользователь")
			return true
		}
	}
	res, ok := s.call(w, r, http.MethodGet, "/api/users/presence?ids="+url.QueryEscape(strings.Join(ids, ",")), nil)
	if ok {
		presence := Object{}
		for _, value := range array(res.data) {
			row := object(value)
			presence[text(row["user_id"])] = Object{"online": boolean(row["is_online"]), "lastSeenAt": row["last_seen_at"], "lastSeenApprox": nil}
		}
		s.wrap(w, http.StatusOK, Object{"presence": presence})
	}
	return true
}
