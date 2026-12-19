package androidcompat

import (
	"net/http"
	"net/url"
	"strings"
)

// Native screens served by api/app/native_extras.py (released 20261205-native-extras-r2).

// reportReason maps a native report reason (free text from the report sheet, Russian or
// English) to GRAM's reasons; anything else is "other" with the original words kept.
func reportReason(raw string) (string, any) {
	lower := strings.ToLower(raw)
	for _, rule := range []struct {
		reason string
		words  []string
	}{
		{"spam", []string{"spam", "спам", "реклам"}},
		{"fraud", []string{"fraud", "scam", "мошен", "обман", "фейк", "fake"}},
		{"violence", []string{"violence", "насили", "угроз", "terror", "террор"}},
		{"adult", []string{"adult", "nsfw", "18+", "порн", "сексу", "nudity", "обнаж"}},
		{"abuse", []string{"abuse", "harass", "hate", "оскорб", "травл", "ненавист", "буллинг"}},
	} {
		for _, word := range rule.words {
			if strings.Contains(lower, word) {
				return rule.reason, nil
			}
		}
	}
	if strings.TrimSpace(raw) == "" {
		return "other", nil
	}
	if len([]rune(raw)) > 300 {
		raw = string([]rune(raw)[:300])
	}
	return "other", raw
}

// usernameFor resolves a native user reference (GRAM id or handle) to a handle.
func (s *Server) usernameFor(w http.ResponseWriter, r *http.Request, ref string) (string, bool) {
	ref = strings.TrimPrefix(strings.TrimSpace(ref), "@")
	if !identifier.MatchString(ref) {
		if ref == "" || len(ref) > 64 {
			s.fail(w, http.StatusBadRequest, "INVALID_REQUEST", "Некорректный пользователь")
			return "", false
		}
		return ref, true
	}
	res, ok := s.call(w, r, http.MethodGet, "/api/users/by-id/"+ref, nil)
	if !ok {
		return "", false
	}
	return text(object(res.data)["username"]), true
}

func (s *Server) profileExtrasRoute(w http.ResponseWriter, r *http.Request, path string, body Object) bool {
	if strings.HasPrefix(path, "/api/contacts") && s.contactsRoute(w, r, path, body) {
		return true
	}
	switch {
	case path == "/api/social/reports" && r.Method == http.MethodPost:
		kinds := map[string]string{"user": "user", "post": "post", "comment": "comment", "message": "message", "community": "community"}
		kind, known := kinds[strings.ToLower(text(body["targetType"]))]
		target := strings.TrimSpace(text(body["targetId"]))
		if !known || target == "" {
			// GRAM moderation has no queue for gifts or stories yet; say so instead of dropping it.
			s.fail(w, http.StatusUnprocessableEntity, "NOT_SUPPORTED", "Жалобы на это пока принимаются только на сайте GRAM")
			return true
		}
		reason, comment := reportReason(text(body["reason"]))
		if _, ok := s.call(w, r, http.MethodPost, "/api/reports", Object{"target_type": kind, "target_id": target, "reason": reason, "comment": comment}); ok {
			s.wrap(w, http.StatusOK, Object{"ok": true})
		}
		return true
	case path == "/api/account/username/check" && r.Method == http.MethodGet:
		res, ok := s.call(w, r, http.MethodGet, "/api/usernames/check?value="+url.QueryEscape(r.URL.Query().Get("value")), nil)
		if ok {
			s.wrap(w, http.StatusOK, Object{"status": object(res.data)["status"], "issue": object(res.data)["issue"]})
		}
		return true
	case path == "/api/social/newcomers" && r.Method == http.MethodGet:
		res, ok := s.call(w, r, http.MethodGet, "/api/users/newcomers?limit=30", nil)
		if ok {
			people := []any{}
			for _, entry := range array(res.data) {
				user := object(entry)
				people = append(people, Object{"id": user["id"], "username": user["username"], "displayName": user["display_name"],
					"avatarUrl": s.absolute(user["avatar_url"]), "joinedAt": user["joined_at"]})
			}
			s.wrap(w, http.StatusOK, Object{"people": people})
		}
		return true
	case path == "/api/account/onboarding/suggestions" && r.Method == http.MethodGet:
		res, ok := s.call(w, r, http.MethodGet, "/api/users/suggestions?interests="+url.QueryEscape(r.URL.Query().Get("interests")), nil)
		if ok {
			people := []any{}
			for _, user := range array(res.data) {
				people = append(people, s.nativePerson(object(user)))
			}
			s.wrap(w, http.StatusOK, Object{"people": people})
		}
		return true
	case path == "/api/account/onboarding" && r.Method == http.MethodPost:
		s.completeOnboarding(w, r, body)
		return true
	case strings.HasPrefix(path, "/api/account/best-friends/") && (r.Method == http.MethodPost || r.Method == http.MethodDelete):
		name, ok := s.usernameFor(w, r, strings.TrimPrefix(path, "/api/account/best-friends/"))
		if !ok {
			return true
		}
		method := http.MethodPut
		if r.Method == http.MethodDelete {
			method = http.MethodDelete
		}
		if _, ok := s.call(w, r, method, "/api/users/me/best-friends/"+url.PathEscape(name), nil); ok {
			s.wrap(w, http.StatusOK, Object{"ok": true, "best": r.Method == http.MethodPost})
		}
		return true
	case strings.HasPrefix(path, "/api/social/users/") && strings.HasSuffix(path, "/notification-mute") && r.Method == http.MethodPost:
		name := strings.TrimPrefix(strings.TrimSuffix(strings.TrimPrefix(path, "/api/social/users/"), "/notification-mute"), "@")
		muted, valid := body["muted"].(bool)
		if name == "" || strings.Contains(name, "/") || !valid {
			s.fail(w, http.StatusBadRequest, "INVALID_REQUEST", "Укажите, отключить ли уведомления")
			return true
		}
		method := http.MethodDelete
		if muted {
			method = http.MethodPut
		}
		res, ok := s.call(w, r, method, "/api/users/"+url.PathEscape(name)+"/notification-mute", nil)
		if ok {
			s.wrap(w, http.StatusOK, Object{"ok": true, "muted": boolean(object(res.data)["muted"])})
		}
		return true
	}
	return false
}

func (s *Server) completeOnboarding(w http.ResponseWriter, r *http.Request, body Object) {
	payload := Object{"username": body["username"], "display_name": body["displayName"], "interests": array(body["interests"]), "onboarding_complete": true}
	if avatar, isText := body["avatarUrl"].(string); isText && avatar != "" {
		payload["avatar_url"] = s.stored(avatar)
	}
	follows := array(body["followUserIds"])
	if len(follows) > 50 {
		s.fail(w, http.StatusBadRequest, "INVALID_REQUEST", "Слишком много подписок за раз")
		return
	}
	res, ok := s.call(w, r, http.MethodPatch, "/api/users/me", payload)
	if !ok {
		return
	}
	r = withRefreshedCookies(r, res.cookies)
	// The chosen people are followed one by one with the usual rules (private accounts become
	// requests, blocks refuse); one refusal does not undo the profile that was just saved.
	failed := 0
	for _, value := range follows {
		ref := text(value)
		if !identifier.MatchString(ref) {
			failed++
			continue
		}
		user, err := s.upstreamRequest(r.Context(), http.MethodGet, "/api/users/by-id/"+ref, nil, upstreamCookies(r))
		if err != nil || user.status != http.StatusOK {
			failed++
			continue
		}
		follow, err := s.upstreamRequest(r.Context(), http.MethodPost, "/api/users/"+url.PathEscape(text(object(user.data)["username"]))+"/follow", nil, upstreamCookies(r))
		if err != nil || follow.status >= 400 {
			failed++
		}
	}
	s.wrap(w, http.StatusOK, Object{"account": account(object(res.data), ""), "followsFailed": failed})
}

// readNotifications serves one page in GRAM's stable order with the native cursor and the
// account-wide unread count (not just the unread rows on this page).
func (s *Server) readNotifications(w http.ResponseWriter, r *http.Request) {
	query := url.Values{"limit": {"50"}}
	if cursor := r.URL.Query().Get("cursor"); cursor != "" {
		query.Set("cursor", cursor)
	}
	page, ok := s.call(w, r, http.MethodGet, "/api/notifications/page?"+query.Encode(), nil)
	if !ok {
		return
	}
	count, ok := s.call(w, withRefreshedCookies(r, page.cookies), http.MethodGet, "/api/notifications/unread-count", nil)
	if !ok {
		return
	}
	items := []any{}
	for _, item := range array(object(page.data)["items"]) {
		items = append(items, s.nativeNotification(object(item)))
	}
	next := object(page.data)["next_cursor"]
	s.wrap(w, http.StatusOK, Object{"notifications": items, "unreadCount": number(object(count.data)["unread_count"]),
		"pageInfo": Object{"hasMore": next != nil, "nextCursor": next, "limit": 50}})
}
