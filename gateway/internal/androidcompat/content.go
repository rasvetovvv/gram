package androidcompat

import (
	"io"
	"net/http"
	"strings"
)

func (s *Server) publishPost(w http.ResponseWriter, r *http.Request, body Object) {
	payload := Object{"content": text(body["content"])}
	if id := text(body["clientPostId"]); id != "" {
		payload["client_post_id"] = id
	}
	hasMedia := strings.TrimSpace(text(body["videoUrl"])) != ""
	for _, image := range array(body["imageUrls"]) {
		hasMedia = hasMedia || strings.TrimSpace(text(image)) != ""
	}
	if strings.TrimSpace(text(payload["content"])) == "" && !hasMedia {
		s.fail(w, http.StatusUnprocessableEntity, "INVALID_REQUEST", "Добавьте текст или фото/видео")
		return
	}
	for _, key := range []string{"audience", "replyPolicy"} {
		if value := text(body[key]); value != "" && value != "EVERYONE" {
			s.fail(w, http.StatusUnprocessableEntity, "NOT_SUPPORTED", "Настройка доступа пока недоступна")
			return
		}
	}
	if len(array(body["attachments"])) > 0 {
		s.fail(w, http.StatusUnprocessableEntity, "NOT_SUPPORTED", "Документы в Preview пока не поддерживаются")
		return
	}
	if poll := object(body["poll"]); len(poll) > 0 {
		translatePoll(payload, poll)
	}
	if images, ok := body["imageUrls"].([]any); ok {
		urls := make([]any, 0, len(images))
		for _, image := range images {
			urls = append(urls, s.gramMedia(image))
		}
		payload["image_urls"] = urls
	}
	if video := body["videoUrl"]; video != nil {
		payload["video_url"] = s.gramMedia(video)
	}
	payload["sensitive"] = boolean(body["isNsfw"])
	res, ok := s.call(w, r, http.MethodPost, "/api/feed", payload)
	if ok {
		s.wrap(w, http.StatusOK, Object{"post": s.post(object(res.data))})
	}
}

func protectedMediaPath(path string) bool {
	if strings.Contains(path, "..") || strings.ContainsAny(path, "\\?#") || strings.Count(path, "/") != 3 {
		return false
	}
	for _, prefix := range []string{"/media/posts/", "/media/chats/", "/media/voice/", "/media/round/", "/media/stories/"} {
		if strings.HasPrefix(path, prefix) && len(path) > len(prefix) {
			return true
		}
	}
	return false
}

func protectedDocumentPath(path string) bool {
	if strings.Contains(path, "..") || strings.ContainsAny(path, "\\?#") || strings.Count(path, "/") != 4 {
		return false
	}
	for _, prefix := range []string{"/api/feed/files/", "/api/chats/files/"} {
		if strings.HasPrefix(path, prefix) && len(path) > len(prefix) {
			return true
		}
	}
	return false
}

func (s *Server) previewMedia(value any) any {
	raw := text(value)
	relative := strings.TrimPrefix(raw, s.publicOrigin)
	if protectedMediaPath(relative) || protectedDocumentPath(relative) {
		return s.publicOrigin + s.cookiePath + relative
	}
	return s.absolute(raw)
}

func (s *Server) gramMedia(value any) string {
	raw := text(value)
	if relative := strings.TrimPrefix(raw, s.publicOrigin+s.cookiePath); relative != raw && (protectedMediaPath(relative) || protectedDocumentPath(relative)) {
		return relative
	}
	return raw
}

func (s *Server) serveMedia(w http.ResponseWriter, r *http.Request, path string) {
	if (r.Method != http.MethodGet && r.Method != http.MethodHead) || !(protectedMediaPath(path) || protectedDocumentPath(path)) {
		http.NotFound(w, r)
		return
	}
	target := *s.upstream
	target.Path = strings.TrimRight(target.Path, "/") + path
	target.RawPath = ""
	request, err := http.NewRequestWithContext(r.Context(), r.Method, target.String(), nil)
	if err != nil {
		http.Error(w, "Media unavailable", http.StatusBadGateway)
		return
	}
	request.Header.Set("Origin", s.publicOrigin)
	for _, cookie := range upstreamCookies(r) {
		request.AddCookie(cookie)
	}
	if requested := r.Header.Get("Range"); requested != "" {
		request.Header.Set("Range", requested)
	}
	response, err := s.client.Do(request)
	if err != nil {
		http.Error(w, "Media unavailable", http.StatusBadGateway)
		return
	}
	defer response.Body.Close()
	if response.StatusCode >= 300 && response.StatusCode < 400 {
		http.Error(w, "Media unavailable", http.StatusBadGateway)
		return
	}
	for _, key := range []string{"Content-Type", "Content-Length", "Content-Range", "Accept-Ranges", "Content-Disposition"} {
		if value := response.Header.Get(key); value != "" {
			w.Header().Set(key, value)
		}
	}
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Security-Policy", "sandbox")
	w.WriteHeader(response.StatusCode)
	if r.Method == http.MethodGet {
		_, _ = io.Copy(w, response.Body)
	}
}
