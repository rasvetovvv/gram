package androidcompat

import (
	"net/http"
	"net/url"
	"strconv"
	"strings"
)

// Native account, privacy and social-graph screens mapped to existing GRAM operations.
// Where GRAM has no equivalent yet the answer is an explicit error, never a fake success.

// nativePreferenceKeys maps native notification preference keys to GRAM settings.
var nativePreferenceKeys = map[string]string{
	"follows": "notify_follows", "likes": "notify_likes", "comments": "notify_comments",
	"gifts": "notify_gifts", "messages": "notify_messages", "stars": "notify_stars",
}

// Native NotificationType (yi.t5) and the entity each GRAM kind's entity_id names.
var notificationKinds = map[string][2]string{
	"like": {"LIKE", "POST"}, "comment": {"COMMENT", "POST"}, "message": {"MESSAGE", "CHAT"},
	"gift": {"GIFT", "GIFT"}, "username": {"MARKETPLACE", ""}, "follow": {"FOLLOW", "USER"},
	"follow_request": {"FOLLOW_REQUEST", "USER"}, "subscription": {"DONATION", "USER"},
	"stars": {"DONATION", ""}, "community": {"CHANNEL_POST", "COMMUNITY"}, "system": {"VERIFICATION", ""},
}

func (s *Server) nativeNotification(v Object) Object {
	kind := notificationKinds[text(v["kind"])]
	var entityType, actor any
	if kind[1] != "" {
		entityType = kind[1]
	}
	if author := object(v["actor"]); len(author) > 0 {
		// NotificationActorPayload requires id and username; a missing actor stays null.
		actor = Object{"id": author["id"], "username": author["username"], "displayName": author["display_name"],
			"avatarUrl": s.absolute(author["avatar_url"]), "verificationBadge": verificationBadge(author), "isFollowing": false}
	}
	typeName := kind[0]
	if typeName == "" {
		typeName = strings.ToUpper(text(v["kind"]))
	}
	// NotificationPayload strings are non-null with defaults: one null fails the whole list.
	return Object{"id": v["id"], "type": typeName, "createdAt": text(v["created_at"]), "isRead": boolean(v["is_read"]),
		"message": text(v["text"]), "entityType": entityType, "entityId": v["entity_id"], "actor": actor,
		"metadata": Object{"gramKind": v["kind"]}}
}

func friendPerson(user Object) Object {
	return Object{"username": user["username"], "displayName": user["display_name"], "avatarUrl": user["avatar_url"],
		"verificationBadge": verificationBadge(user), "online": boolean(user["is_online"]), "best": false}
}

// sessionPlatform names the device family from the stored user agent; nothing is invented.
func sessionPlatform(agent string) any {
	lower := strings.ToLower(agent)
	switch {
	case strings.Contains(lower, "gram-android-compatibility"):
		return "GRAM Preview (Android)"
	case strings.Contains(lower, "android"):
		return "Android"
	case strings.Contains(lower, "iphone") || strings.Contains(lower, "ipad"):
		return "iOS"
	case strings.Contains(lower, "windows"):
		return "Windows"
	case strings.Contains(lower, "mac os"):
		return "macOS"
	case strings.Contains(lower, "linux"):
		return "Linux"
	}
	return nil
}

func (s *Server) profileMoreRoute(w http.ResponseWriter, r *http.Request, path string, body Object) bool {
	switch {
	case path == "/api/account/emoji-status" && r.Method == http.MethodPost:
		emoji, valid := optionalString(body["emoji"])
		if !valid {
			s.fail(w, http.StatusBadRequest, "INVALID_REQUEST", "Некорректный эмодзи-статус")
			return true
		}
		// GRAM checks Premium for a new emoji and treats an empty value as "no status".
		res, ok := s.call(w, r, http.MethodPatch, "/api/users/me/settings", Object{"status_emoji": emoji})
		if ok {
			s.wrap(w, http.StatusOK, Object{"ok": true, "emojiStatus": object(res.data)["status_emoji"]})
		}
		return true
	case path == "/api/social/note" && r.Method == http.MethodDelete:
		if _, ok := s.call(w, r, http.MethodPut, "/api/users/me/note", Object{"content": ""}); ok {
			s.wrap(w, http.StatusOK, Object{"ok": true})
		}
		return true
	case path == "/api/social/notifications/preferences" && r.Method == http.MethodGet:
		res, ok := s.call(w, r, http.MethodGet, "/api/users/me/settings", nil)
		if ok {
			preferences := Object{}
			for native, gram := range nativePreferenceKeys {
				if value, found := object(res.data)[gram].(bool); found {
					preferences[native] = value
				}
			}
			extras, ok := s.call(w, withRefreshedCookies(r, res.cookies), http.MethodGet, "/api/users/me/preferences", nil)
			if !ok {
				return true
			}
			for key, value := range object(object(extras.data)["notification_extras"]) {
				preferences[key] = value
			}
			s.wrap(w, http.StatusOK, Object{"preferences": preferences})
		}
		return true
	case path == "/api/social/notifications/preferences" && r.Method == http.MethodPatch:
		payload, extras := Object{}, Object{}
		for key, value := range body {
			enabled, isBool := value.(bool)
			gram, known := nativePreferenceKeys[key]
			switch {
			case !isBool:
				s.fail(w, http.StatusBadRequest, "INVALID_REQUEST", "Настройка уведомлений должна быть включена или выключена")
				return true
			case known:
				payload[gram] = enabled
			default:
				// Native-only switches are stored by native_extras, which refuses unknown keys.
				extras[key] = enabled
			}
		}
		if len(payload)+len(extras) == 0 {
			s.fail(w, http.StatusBadRequest, "INVALID_REQUEST", "Укажите настройку уведомлений")
			return true
		}
		if len(extras) > 0 {
			if _, ok := s.call(w, r, http.MethodPatch, "/api/users/me/preferences", Object{"notification_extras": extras}); !ok {
				return true
			}
		}
		if len(payload) > 0 {
			if _, ok := s.call(w, r, http.MethodPatch, "/api/users/me/settings", payload); !ok {
				return true
			}
		}
		s.wrap(w, http.StatusOK, Object{"ok": true})
		return true
	case path == "/api/account/password" && r.Method == http.MethodPost:
		current, okCurrent := body["currentPassword"].(string)
		next, okNext := body["newPassword"].(string)
		if !okCurrent || !okNext || current == "" || next == "" {
			s.fail(w, http.StatusBadRequest, "INVALID_REQUEST", "Введите текущий и новый пароль")
			return true
		}
		// With 2FA on, GRAM also needs a code; its own error explains that to the user.
		payload := Object{"current_password": current, "new_password": next}
		if code := text(body["twoFactorCode"]); code != "" {
			payload["two_factor_code"] = code
		}
		if _, ok := s.call(w, r, http.MethodPost, "/api/auth/password", payload); ok {
			s.wrap(w, http.StatusOK, Object{"ok": true})
		}
		return true
	case path == "/api/account/delete" && r.Method == http.MethodPost:
		password, valid := body["password"].(string)
		if !valid || password == "" {
			s.fail(w, http.StatusBadRequest, "INVALID_REQUEST", "Введите пароль для удаления аккаунта")
			return true
		}
		// Refresh an expired session first; the delete itself is never retried (see call).
		fresh, ok := s.call(w, r, http.MethodGet, "/api/users/me", nil)
		if !ok {
			return true
		}
		if _, ok := s.call(w, withRefreshedCookies(r, fresh.cookies), http.MethodDelete, "/api/users/me", Object{"password": password}); ok {
			s.setCookie(w, "gram_access", "", -1)
			s.setCookie(w, "auth_refresh_token", "", -1)
			s.wrap(w, http.StatusOK, Object{"ok": true})
		}
		return true
	case path == "/api/account/sessions" && r.Method == http.MethodGet:
		res, ok := s.call(w, r, http.MethodGet, "/api/auth/sessions", nil)
		if ok {
			sessions := []any{}
			for _, entry := range array(res.data) {
				row := object(entry)
				sessions = append(sessions, Object{"id": row["id"], "userAgent": row["user_agent"], "ipAddress": row["ip_address"],
					"deviceName": nil, "platform": sessionPlatform(text(row["user_agent"])), "appVersion": nil,
					"createdAt": row["created_at"], "lastSeenAt": nil, "current": boolean(row["current"])})
			}
			s.wrap(w, http.StatusOK, Object{"sessions": sessions})
		}
		return true
	case path == "/api/account/sessions/revoke" && r.Method == http.MethodPost:
		id := text(body["sessionId"])
		if !identifier.MatchString(id) {
			s.fail(w, http.StatusBadRequest, "INVALID_REQUEST", "Некорректный сеанс")
			return true
		}
		if _, ok := s.call(w, r, http.MethodDelete, "/api/auth/sessions/"+id, nil); ok {
			s.wrap(w, http.StatusOK, Object{"ok": true})
		}
		return true
	case path == "/api/account/sessions/revoke-others" && r.Method == http.MethodPost:
		if _, ok := s.call(w, r, http.MethodDelete, "/api/auth/sessions", nil); ok {
			s.wrap(w, http.StatusOK, Object{"ok": true})
		}
		return true
	case strings.HasPrefix(path, "/api/account/two-factor/"):
		// GRAM enrols TOTP only after the account password and turns it off only with password
		// and a current code; the native screens send neither, so they cannot be honoured here.
		s.fail(w, http.StatusConflict, "USE_WEBSITE", "Двухфакторную защиту включают и отключают в настройках безопасности на сайте GRAM")
		return true
	case strings.HasPrefix(path, "/api/social/users/") && r.Method == http.MethodGet:
		rest := strings.TrimPrefix(path, "/api/social/users/")
		name, action, _ := strings.Cut(rest, "/")
		name = strings.TrimPrefix(name, "@")
		if name == "" || len(name) > 64 {
			return false
		}
		switch action {
		case "profile-views":
			s.readProfileVisitors(w, r, name)
			return true
		case "friends":
			s.readFriends(w, r, name)
			return true
		}
	}
	return false
}

func (s *Server) readProfileVisitors(w http.ResponseWriter, r *http.Request, name string) {
	me, ok := s.call(w, r, http.MethodGet, "/api/users/me", nil)
	if !ok {
		return
	}
	if !strings.EqualFold(text(object(me.data)["username"]), name) {
		// GRAM shows visitors only to the profile's owner.
		s.fail(w, http.StatusForbidden, "FORBIDDEN", "Посетителей видит только владелец профиля")
		return
	}
	res, ok := s.call(w, withRefreshedCookies(r, me.cookies), http.MethodGet, "/api/users/me/profile-views", nil)
	if !ok {
		return
	}
	users := []any{}
	for _, entry := range array(res.data) {
		row := object(entry)
		user := object(row["user"])
		if len(user) == 0 {
			continue // a visitor who hides presence is counted, never named
		}
		users = append(users, Object{"id": user["id"], "username": user["username"], "displayName": user["display_name"],
			"avatarUrl": s.absolute(user["avatar_url"]), "verificationBadge": verificationBadge(user),
			"isFollowing": false, "isViewer": false, "viewedAt": row["viewed_at"]})
	}
	s.wrap(w, http.StatusOK, Object{"users": users})
}

// readFriends serves both native friends views. GRAM returns at most 200 mutual follows per
// request; search, filters and paging are applied to that set.
func (s *Server) readFriends(w http.ResponseWriter, r *http.Request, name string) {
	query := r.URL.Query()
	owner, ok := s.call(w, r, http.MethodGet, "/api/users/"+url.PathEscape(name)+"/friends?limit=200", nil)
	if !ok {
		return
	}
	r = withRefreshedCookies(r, owner.cookies)
	me, ok := s.call(w, r, http.MethodGet, "/api/users/me", nil)
	if !ok {
		return
	}
	isOwner := strings.EqualFold(text(object(me.data)["username"]), name)
	friends := object(owner.data)
	items := array(friends["items"])
	extra, ok := s.call(w, r, http.MethodGet, "/api/users/"+url.PathEscape(name)+"/friends/extra", nil)
	if !ok {
		return
	}
	best := map[string]bool{}
	for _, username := range array(object(extra.data)["best"]) {
		best[strings.ToLower(text(username))] = true
	}
	bestRows := []any{}
	for _, item := range items {
		if best[strings.ToLower(text(object(item)["username"]))] {
			bestRows = append(bestRows, item)
		}
	}
	mutual := []any{}
	if !isOwner {
		viewer, ok := s.call(w, r, http.MethodGet, "/api/users/"+url.PathEscape(text(object(me.data)["username"]))+"/friends?limit=200", nil)
		if !ok {
			return
		}
		mine := map[string]bool{}
		for _, item := range array(object(viewer.data)["items"]) {
			mine[text(object(item)["id"])] = true
		}
		for _, item := range items {
			if mine[text(object(item)["id"])] {
				mutual = append(mutual, item)
			}
		}
	}
	people := func(rows []any, limit int) []any {
		out := []any{}
		for _, row := range rows {
			if len(out) == limit {
				break
			}
			card := friendPerson(object(row))
			card["best"] = best[strings.ToLower(text(object(row)["username"]))]
			out = append(out, card)
		}
		return out
	}
	online := []any{}
	for _, item := range items {
		if boolean(object(item)["is_online"]) {
			online = append(online, item)
		}
	}
	if query.Get("view") != "list" {
		v := object(extra.data)
		s.wrap(w, http.StatusOK, Object{"isOwner": isOwner, "total": number(friends["total"]), "bestCount": number(v["best_count"]), "maxBest": number(v["max_best"]),
			"grid": people(items, 9), "online": Object{"count": number(friends["online"]), "sample": people(online, 3)},
			"mutual": Object{"count": len(mutual), "sample": people(mutual, 3)}, "weAreBest": boolean(v["we_are_best"])})
		return
	}
	var selected []any
	switch query.Get("filter") {
	case "online":
		selected = online
	case "mutual":
		selected = mutual
	case "best":
		selected = bestRows // only the owner receives the list
	default:
		selected = items
	}
	if needle := strings.ToLower(strings.TrimSpace(query.Get("q"))); needle != "" {
		filtered := []any{}
		for _, item := range selected {
			row := object(item)
			if strings.Contains(strings.ToLower(text(row["username"])), needle) || strings.Contains(strings.ToLower(text(row["display_name"])), needle) {
				filtered = append(filtered, item)
			}
		}
		selected = filtered
	}
	offset, _ := strconv.Atoi(query.Get("offset"))
	if offset < 0 || offset > len(selected) {
		offset = len(selected)
	}
	const page = 30
	end := min(offset+page, len(selected))
	var next any
	if end < len(selected) {
		next = end
	}
	s.wrap(w, http.StatusOK, Object{"people": people(selected[offset:end], page), "nextOffset": next})
}
