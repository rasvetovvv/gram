package androidcompat

import (
	"net/http"
	"net/url"
	"strings"
)

func (s *Server) nativeComment(v Object) Object {
	author := s.nativePerson(object(v["author"]))
	author["isViewer"] = boolean(v["can_edit"])
	return Object{"id": v["id"], "postId": v["post_id"], "content": text(v["content"]), "author": author,
		"createdAt": v["created_at"], "editedAt": v["edited_at"], "likesCount": number(v["likes_count"]),
		"likedByViewer": boolean(v["liked_by_me"]), "repliesCount": number(v["replies_count"]),
		"replyToId": v["parent_id"], "replyToDisplayName": v["reply_to_display_name"],
		"isAuthorOfPost": text(object(v["author"])["id"]) != "" && object(v["author"])["id"] == v["post_author_id"],
		"canDelete":      boolean(v["can_delete"]), "imageUrl": s.previewMedia(v["image_url"]),
		"videoUrl": s.previewMedia(v["video_url"]), "videoDurationMs": v["video_duration_ms"]}
}

func (s *Server) commentPage(w http.ResponseWriter, r *http.Request, target string) {
	q := url.Values{}
	for _, key := range []string{"cursor", "limit", "sort"} {
		if value := r.URL.Query().Get(key); value != "" {
			q.Set(key, value)
		}
	}
	res, ok := s.call(w, r, http.MethodGet, target+"?"+q.Encode(), nil)
	if !ok {
		return
	}
	v := object(res.data)
	comments := []any{}
	for _, row := range array(v["comments"]) {
		comments = append(comments, s.nativeComment(object(row)))
	}
	s.wrap(w, http.StatusOK, Object{"comments": comments, "pageInfo": Object{"hasMore": boolean(v["has_more"]), "nextCursor": v["next_cursor"], "limit": number(v["limit"])}})
}

// PostDraftPollPayload requires a non-null integer, with a native default of one day.
// Existing untimed GRAM polls stay untimed until a new post is published in Preview.
func pollDays(value any) any {
	if value == nil {
		return 1
	}
	return value
}

func translatePoll(payload, poll Object) {
	payload["poll_options"] = poll["options"]
	payload["poll_duration_days"] = pollDays(poll["durationDays"])
}

func (s *Server) nativeDraft(v Object) Object {
	images := []any{}
	for _, image := range array(v["image_urls"]) {
		images = append(images, s.previewMedia(image))
	}
	var poll any
	if options := array(v["poll_options"]); len(options) > 0 {
		poll = Object{"options": options, "durationDays": pollDays(v["poll_duration_days"])}
	}
	return Object{"id": v["id"], "content": text(v["content"]), "imageUrls": images,
		"videoUrl": s.previewMedia(v["video_url"]), "audience": "EVERYONE", "isNsfw": boolean(v["sensitive"]),
		"poll": poll, "updatedAt": v["updated_at"]}
}

// postSystemRoute handles complete thread actions and native state envelopes. It is called
// before the legacy post route, which still serves the ordinary single-post CRUD/actions.
func (s *Server) postSystemRoute(w http.ResponseWriter, r *http.Request, path string, body Object) bool {
	method := r.Method
	if path == "/api/social/share-targets" && method == http.MethodGet {
		res, ok := s.call(w, r, method, "/api/feed/share-targets?q="+url.QueryEscape(r.URL.Query().Get("q")), nil)
		if ok {
			out := Object{}
			for _, key := range []string{"conversations", "people", "channels"} {
				rows := []any{}
				for _, raw := range array(object(res.data)[key]) {
					row := object(raw)
					rows = append(rows, Object{
						"kind": row["kind"], "id": row["id"], "title": text(row["title"]),
						"username": text(row["username"]), "avatarUrl": s.absolute(row["avatar_url"]),
						"isSelf": boolean(row["is_self"]), "isGroup": boolean(row["is_group"]),
					})
				}
				out[key] = rows
			}
			s.wrap(w, http.StatusOK, out)
		}
		return true
	}
	if path == "/api/social/bookmarks" && method == http.MethodGet {
		res, ok := s.call(w, r, method, "/api/feed/bookmarks", nil)
		if ok {
			posts := []any{}
			for _, row := range array(res.data) {
				posts = append(posts, s.post(object(row)))
			}
			s.wrap(w, http.StatusOK, Object{"posts": posts})
		}
		return true
	}
	const drafts = "/api/social/drafts"
	if path == drafts || strings.HasPrefix(path, drafts+"/") {
		target := "/api/feed/drafts"
		if path != drafts {
			id := strings.TrimPrefix(path, drafts+"/")
			if !identifier.MatchString(id) {
				s.fail(w, 400, "INVALID_REQUEST", "Некорректный черновик")
				return true
			}
			target += "/" + id
		}
		if method == http.MethodGet && path == drafts {
			res, ok := s.call(w, r, method, target, nil)
			if ok {
				rows := []any{}
				for _, row := range array(res.data) {
					rows = append(rows, s.nativeDraft(object(row)))
				}
				s.wrap(w, 200, Object{"drafts": rows})
			}
			return true
		}
		if method == http.MethodDelete && path != drafts {
			if _, ok := s.call(w, r, method, target, nil); ok {
				s.wrap(w, 200, Object{"ok": true})
			}
			return true
		}
		if (method == http.MethodPost && path == drafts) || (method == http.MethodPatch && path != drafts) {
			if audience := text(body["audience"]); audience != "" && audience != "EVERYONE" {
				s.fail(w, 422, "NOT_SUPPORTED", "Аудитория черновика ещё подключается")
				return true
			}
			poll := object(body["poll"])
			images := []any{}
			for _, image := range array(body["imageUrls"]) {
				images = append(images, s.gramMedia(image))
			}
			payload := Object{"content": text(body["content"]), "image_urls": images,
				"video_url": s.gramMedia(body["videoUrl"]), "sensitive": boolean(body["isNsfw"])}
			if len(poll) > 0 {
				translatePoll(payload, poll)
			}
			res, ok := s.call(w, r, method, target, payload)
			if ok {
				s.wrap(w, 200, Object{"draft": s.nativeDraft(object(res.data))})
			}
			return true
		}
		return false
	}
	const comments = "/api/social/comments/"
	if strings.HasPrefix(path, comments) {
		parts := strings.Split(strings.TrimPrefix(path, comments), "/")
		if !identifier.MatchString(parts[0]) || len(parts) > 2 {
			s.fail(w, 400, "INVALID_REQUEST", "Некорректный комментарий")
			return true
		}
		target := "/api/comments/" + parts[0]
		if len(parts) == 2 && parts[1] == "replies" && method == http.MethodGet {
			s.commentPage(w, r, target+"/replies")
			return true
		}
		if len(parts) == 2 && parts[1] == "like" && method == http.MethodPost {
			res, ok := s.call(w, r, method, target+"/like", nil)
			if ok {
				s.wrap(w, 200, camelObject(res.data))
			}
			return true
		}
		if len(parts) == 1 && (method == http.MethodPatch || method == http.MethodDelete) {
			var payload any
			if method == http.MethodPatch {
				payload = Object{"content": body["content"]}
			}
			res, ok := s.call(w, r, method, target, payload)
			if ok {
				if method == http.MethodDelete {
					s.wrap(w, 200, Object{"ok": true})
				} else {
					s.wrap(w, 200, Object{"comment": s.nativeComment(object(res.data))})
				}
			}
			return true
		}
		return false
	}
	const posts = "/api/social/posts/"
	if !strings.HasPrefix(path, posts) {
		return false
	}
	parts := strings.Split(strings.TrimPrefix(path, posts), "/")
	if len(parts) != 2 || !identifier.MatchString(parts[0]) {
		return false
	}
	target := "/api/feed/" + parts[0]
	if parts[1] == "share" && method == http.MethodPost {
		res, ok := s.call(w, r, method, target+"/share", Object{"targets": body["targets"], "comment": body["comment"]})
		if ok {
			s.wrap(w, http.StatusOK, Object{"sent": number(object(res.data)["sent"])})
		}
		return true
	}
	if parts[1] == "viewers" && method == http.MethodGet {
		q := url.Values{}
		if limit := r.URL.Query().Get("limit"); limit != "" {
			q.Set("limit", limit)
		}
		res, ok := s.call(w, r, method, target+"/viewers?"+q.Encode(), nil)
		if ok {
			users := []any{}
			for _, user := range array(res.data) {
				users = append(users, s.nativePerson(object(user)))
			}
			s.wrap(w, 200, Object{"users": users})
		}
		return true
	}
	if parts[1] == "not-interested" && method == http.MethodPost {
		scope := text(body["scope"])
		if scope != "post" && scope != "author" {
			s.fail(w, 422, "INVALID_REQUEST", "Укажите публикацию или автора")
			return true
		}
		if _, ok := s.call(w, r, method, target+"/not-interested?scope="+scope, nil); ok {
			s.wrap(w, 200, Object{"ok": true})
		}
		return true
	}
	if parts[1] == "poll" && method == http.MethodPost {
		option := text(body["optionId"])
		if len(option) != 1 || option[0] < '0' || option[0] > '3' {
			s.fail(w, 422, "INVALID_REQUEST", "Некорректный вариант ответа")
			return true
		}
		if res, ok := s.call(w, r, method, target+"/poll/"+option, nil); ok {
			s.wrap(w, 200, Object{"post": s.post(object(res.data))})
		}
		return true
	}
	if parts[1] == "comments" {
		if method == http.MethodGet {
			s.commentPage(w, r, target+"/comments/page")
			return true
		}
		if method == http.MethodPost {
			if text(body["imageUrl"]) != "" || text(body["videoUrl"]) != "" {
				s.fail(w, 422, "NOT_SUPPORTED", "Вложения комментариев ещё подключаются")
				return true
			}
			res, ok := s.call(w, r, method, target+"/comments/native", Object{"content": body["content"], "parent_id": body["replyToId"]})
			if ok {
				s.wrap(w, 200, Object{"comment": s.nativeComment(object(res.data))})
			}
			return true
		}
	}
	if (parts[1] == "pin" || parts[1] == "mute-notifications") && method == http.MethodPost {
		res, ok := s.call(w, r, http.MethodGet, target, nil)
		if !ok {
			return true
		}
		post := object(res.data)
		action, field, key := "pin", "is_pinned", "pinned"
		if parts[1] == "mute-notifications" {
			action, field, key = "mute", "is_muted", "muted"
		}
		effective := http.MethodPost
		if boolean(post[field]) {
			effective = http.MethodDelete
		}
		// A read may rotate an expired session. Carry those cookies into the mutation,
		// rather than refreshing the old request a second time and revoking the session.
		next := withRefreshedCookies(r, res.cookies)
		if _, ok := s.call(w, next, effective, target+"/"+action, nil); ok {
			s.wrap(w, 200, Object{key: !boolean(post[field])})
		}
		return true
	}
	return false
}
