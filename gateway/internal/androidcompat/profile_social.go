package androidcompat

import (
	"net/http"
	"strings"
)

func nativeFollowState(value Object) Object {
	following := boolean(value["is_following"])
	return Object{"ok": true, "following": following, "isFollowing": following,
		"requested": boolean(value["requested"]), "followersCount": number(value["followers_count"]),
		"followingCount": number(value["following_count"])}
}

func (s *Server) changeProfileFollow(w http.ResponseWriter, r *http.Request, target string) {
	method := r.Method
	if method == http.MethodPost {
		// Native H3 uses POST for both follow and unfollow/cancel request.
		// GRAM deliberately has separate, idempotent website operations.
		current, ok := s.call(w, r, http.MethodGet, target, nil)
		if !ok {
			return
		}
		r = withRefreshedCookies(r, current.cookies)
		profile := object(current.data)
		if boolean(profile["is_following"]) || boolean(profile["follow_requested"]) {
			method = http.MethodDelete
		}
	}
	res, ok := s.call(w, r, method, target+"/follow", nil)
	if ok {
		s.wrap(w, http.StatusOK, nativeFollowState(object(res.data)))
	}
}

func (s *Server) profileSocialRoute(w http.ResponseWriter, r *http.Request, path string, body Object) bool {
	if path == "/api/social/blocks" && r.Method == http.MethodGet {
		res, ok := s.call(w, r, http.MethodGet, "/api/users/me/blocked", nil)
		if ok {
			blocked := []any{}
			for _, row := range array(res.data) {
				blocked = append(blocked, s.nativePerson(object(row)))
			}
			s.wrap(w, http.StatusOK, Object{"blocked": blocked})
		}
		return true
	}
	if path == "/api/social/follow-requests" && r.Method == http.MethodGet {
		res, ok := s.call(w, r, http.MethodGet, "/api/users/me/follow-requests", nil)
		if ok {
			requests := []any{}
			for _, row := range array(res.data) {
				entry := object(row)
				user := s.nativePerson(object(entry["user"]))
				// The native action submits this id; it is the request row, not a user id.
				user["id"] = entry["id"]
				requests = append(requests, user)
			}
			s.wrap(w, http.StatusOK, Object{"requests": requests})
		}
		return true
	}
	const prefix = "/api/social/follow-requests/"
	if !strings.HasPrefix(path, prefix) {
		return false
	}
	id := strings.TrimPrefix(path, prefix)
	action := text(body["action"])
	if r.Method != http.MethodPost || !identifier.MatchString(id) || (action != "accept" && action != "decline") {
		s.fail(w, http.StatusBadRequest, "INVALID_REQUEST", "Проверьте заявку и действие")
		return true
	}
	method := http.MethodPost
	if action == "decline" {
		method = http.MethodDelete
	}
	res, ok := s.call(w, r, method, "/api/users/me/follow-requests/"+id, nil)
	if ok {
		if action == "accept" {
			s.wrap(w, http.StatusOK, nativeFollowState(object(res.data)))
		} else {
			s.wrap(w, http.StatusOK, Object{"ok": true})
		}
	}
	return true
}
