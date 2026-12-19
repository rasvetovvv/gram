package androidcompat

import (
	"net/http"
	"net/url"
	"path"
	"strings"
	"time"
)

func (s *Server) story(value Object) Object {
	kind := "IMAGE"
	media, _ := url.Parse(text(value["media_url"]))
	if media != nil {
		switch strings.ToLower(path.Ext(media.Path)) {
		case ".mp4", ".webm", ".mov", ".m4v":
			kind = "VIDEO"
		}
	}
	var thumbnail any
	editor := object(value["editor"])
	if configured := text(editor["type"]); configured != "" {
		kind = configured
	}
	if kind == "IMAGE" {
		thumbnail = s.previewMedia(value["media_url"])
	}
	caption := text(value["title"])
	if len(editor) > 0 {
		caption = text(editor["text"])
	}
	return Object{
		"id": value["id"], "type": kind, "text": caption,
		"mediaUrl": s.previewMedia(value["media_url"]), "thumbnailUrl": thumbnail,
		"backgroundColor": editor["backgroundColor"], "layers": array(editor["layers"]),
		"createdAt": value["created_at"], "viewedByViewer": boolean(value["seen"]) || boolean(value["is_mine"]),
		"viewsCount": number(value["views_count"]),
	}
}

func (s *Server) storyGroup(author Object, rows []any, self bool) Object {
	stories := make([]any, 0, len(rows))
	var latest string
	var latestTime time.Time
	unseen := false
	for _, value := range rows {
		row := object(value)
		story := s.story(row)
		if self {
			story["viewedByViewer"] = true
		}
		unseen = unseen || !boolean(story["viewedByViewer"])
		stories = append(stories, story)
		if date, err := time.Parse(time.RFC3339Nano, text(row["created_at"])); err == nil && (latest == "" || date.After(latestTime)) {
			latest, latestTime = text(row["created_at"]), date
		}
	}
	return Object{
		"author": Object{"id": author["id"], "username": author["username"], "displayName": author["display_name"],
			"avatarUrl": s.absolute(author["avatar_url"]), "verificationBadge": verificationBadge(author), "isViewer": self},
		"latestCreatedAt": latest, "hasUnviewed": unseen, "stories": stories,
	}
}

func (s *Server) readProfileStories(w http.ResponseWriter, r *http.Request, target string) {
	res, ok := s.call(w, r, http.MethodGet, target+"/stories", nil)
	if !ok {
		return
	}
	rows := array(res.data)
	var group any
	if len(rows) > 0 {
		first := object(rows[0])
		group = s.storyGroup(object(first["author"]), rows, boolean(first["is_mine"]))
	}
	s.wrap(w, http.StatusOK, Object{"stories": group})
}

func (s *Server) storyRoute(w http.ResponseWriter, r *http.Request, route string, body Object) bool {
	if route == "/api/social/stories" && r.Method == http.MethodPost {
		editor := Object{"type": body["type"], "text": text(body["text"]), "layers": array(body["layers"]), "visibility": firstText(body["visibility"], "PUBLIC")}
		if color := text(body["backgroundColor"]); color != "" {
			editor["backgroundColor"] = color
		}
		title := []rune(text(body["text"]))
		if len(title) > 120 {
			title = title[:120]
		}
		res, ok := s.call(w, r, http.MethodPost, "/api/users/me/stories", Object{
			"title": string(title), "media_url": s.gramMedia(body["mediaUrl"]), "editor": editor,
			"highlight": false, "expires_at": time.Now().UTC().Add(24 * time.Hour).Format(time.RFC3339),
		})
		if ok {
			s.wrap(w, http.StatusOK, Object{"ok": true, "story": s.story(object(res.data))})
		}
		return true
	}
	if route == "/api/social/stories" && r.Method == http.MethodGet {
		res, ok := s.call(w, r, http.MethodGet, "/api/stories/feed", nil)
		if ok {
			groups := []any{}
			for _, value := range array(res.data) {
				entry := object(value)
				if rows := array(entry["stories"]); len(rows) > 0 {
					groups = append(groups, s.storyGroup(object(entry["author"]), rows, boolean(entry["is_me"])))
				}
			}
			s.wrap(w, http.StatusOK, Object{"stories": groups})
		}
		return true
	}
	if !strings.HasPrefix(route, "/api/social/stories/") {
		return false
	}
	parts := strings.Split(strings.TrimPrefix(route, "/api/social/stories/"), "/")
	if len(parts) == 1 && r.Method == http.MethodDelete {
		if !identifier.MatchString(parts[0]) {
			s.fail(w, http.StatusBadRequest, "INVALID_REQUEST", "Некорректная история")
			return true
		}
		if _, ok := s.call(w, r, http.MethodDelete, "/api/users/me/stories/"+parts[0], nil); ok {
			s.wrap(w, http.StatusOK, Object{"ok": true})
		}
		return true
	}
	if len(parts) != 2 || !(parts[1] == "view" && r.Method == http.MethodPost || parts[1] == "viewers" && r.Method == http.MethodGet) {
		return false
	}
	if !identifier.MatchString(parts[0]) {
		s.fail(w, http.StatusBadRequest, "INVALID_REQUEST", "Некорректная история")
		return true
	}
	res, ok := s.call(w, r, r.Method, "/api/stories/"+parts[0]+"/"+parts[1], nil)
	if !ok {
		return true
	}
	if parts[1] == "view" {
		s.wrap(w, http.StatusOK, Object{"ok": true})
		return true
	}
	viewers := []any{}
	for _, value := range array(res.data) {
		row := object(value)
		user := object(row["user"])
		viewers = append(viewers, Object{"viewedAt": row["at"], "user": Object{"id": user["id"],
			"username": user["username"], "displayName": user["display_name"], "avatarUrl": s.absolute(user["avatar_url"])}})
	}
	s.wrap(w, http.StatusOK, Object{"counts": Object{"views": len(viewers)}, "viewers": viewers})
	return true
}
