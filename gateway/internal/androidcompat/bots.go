package androidcompat

import (
	"net/http"
	"net/url"
	"strings"
)

// d.p/U/G/l4/k0/a2/o/A4: native bot manager, credentials and Stars revenue.
func (s *Server) nativeBot(row Object) Object {
	result := object(camelObject(row))
	result["avatarUrl"] = s.absolute(row["avatar_url"])
	return result
}

func (s *Server) botRoute(w http.ResponseWriter, r *http.Request, path string, body Object) bool {
	const base = "/api/bots"
	if path != base && !strings.HasPrefix(path, base+"/") {
		return false
	}
	if path == base+"/check-username" && r.Method == http.MethodGet {
		res, ok := s.call(w, r, http.MethodGet, base+"/check-username?username="+url.QueryEscape(r.URL.Query().Get("username")), nil)
		if ok {
			s.wrap(w, http.StatusOK, camelObject(res.data))
		}
		return true
	}
	if path == base && r.Method == http.MethodGet {
		res, ok := s.call(w, r, http.MethodGet, base, nil)
		if ok {
			bots := []any{}
			for _, row := range array(res.data) {
				bots = append(bots, s.nativeBot(object(row)))
			}
			s.wrap(w, http.StatusOK, Object{"bots": bots})
		}
		return true
	}
	target := base
	method := r.Method
	var payload Object
	if path == base && method == http.MethodPost {
		payload = Object{"username_base": body["usernameBase"], "display_name": body["displayName"]}
		if about, found := body["about"]; found {
			payload["about"] = about
		}
	} else {
		parts := strings.Split(strings.TrimPrefix(path, base+"/"), "/")
		if len(parts) > 2 || !identifier.MatchString(parts[0]) {
			s.fail(w, http.StatusBadRequest, "INVALID_REQUEST", "Некорректный бот")
			return true
		}
		target += "/" + parts[0]
		if len(parts) == 1 && method == http.MethodPatch {
			payload = Object{}
			for from, to := range map[string]string{"displayName": "display_name", "about": "about", "description": "description", "commands": "commands", "privacyMode": "privacy_mode", "canJoinGroups": "can_join_groups", "active": "active"} {
				if value, found := body[from]; found {
					payload[to] = value
				}
			}
		} else if len(parts) == 1 && method == http.MethodDelete {
			// Preserving historical messages is a backend decision; native only receives success.
		} else if len(parts) == 2 && ((parts[1] == "token" && method == http.MethodPost) || (parts[1] == "revenue" && method == http.MethodGet) || (parts[1] == "withdraw" && method == http.MethodPost)) {
			target += "/" + parts[1]
			if parts[1] == "withdraw" {
				payload = Object{"amount_stars": body["amountStars"]}
			}
		} else {
			s.fail(w, http.StatusMethodNotAllowed, "INVALID_REQUEST", "Недопустимое действие с ботом")
			return true
		}
	}
	res, ok := s.call(w, r, method, target, payload)
	if !ok {
		return true
	}
	switch {
	case method == http.MethodDelete:
		s.wrap(w, http.StatusOK, Object{"ok": true})
	case strings.HasSuffix(target, "/revenue") || strings.HasSuffix(target, "/withdraw"):
		s.wrap(w, http.StatusOK, camelObject(res.data))
	case strings.HasSuffix(target, "/token") || target == base:
		row := object(res.data)
		s.wrap(w, http.StatusOK, Object{"bot": s.nativeBot(object(row["bot"])), "token": row["token"]})
	default:
		s.wrap(w, http.StatusOK, Object{"bot": s.nativeBot(object(res.data))})
	}
	return true
}
