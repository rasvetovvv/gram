package androidcompat

import (
	"net/http"
	"net/url"
	"strconv"
)

func (s *Server) chatHistory(w http.ResponseWriter, r *http.Request, id string, chat Object, members []any) {
	limit := 100
	if raw := r.URL.Query().Get("limit"); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed < 1 || parsed > 100 {
			s.fail(w, 400, "INVALID_REQUEST", "Некорректный размер страницы")
			return
		}
		limit = parsed
	}
	before := r.URL.Query().Get("before")
	if before == "" {
		before = r.URL.Query().Get("cursor")
	}
	if before != "" && !identifier.MatchString(before) {
		s.fail(w, 400, "INVALID_REQUEST", "Некорректный курсор сообщений")
		return
	}
	// GRAM returns chronological order. One extra oldest row determines whether
	// a further page actually exists, including the exact-page-size boundary.
	query := url.Values{"limit": []string{strconv.Itoa(limit + 1)}}
	if before != "" {
		query.Set("before", before)
	}
	result, ok := s.call(w, r, http.MethodGet, "/api/chats/"+id+"/messages?"+query.Encode(), nil)
	if !ok {
		return
	}
	values := array(result.data)
	hasMore := len(values) > limit
	if hasMore {
		values = values[len(values)-limit:]
	}
	var cursor any
	if hasMore {
		cursor = object(values[0])["id"]
	}
	page := Object{"hasMore": hasMore, "oldestCursor": cursor}
	if before != "" {
		messages := []any{}
		for _, value := range values {
			messages = append(messages, s.message(object(value)))
		}
		s.wrap(w, 200, Object{"messages": messages, "messagesPageInfo": page})
		return
	}
	payload := s.snapshot(chat, values, members)
	payload["messagesPageInfo"] = page
	s.wrap(w, 200, payload)
}
