package androidcompat

import "net/http"

// Membership and secret-chat checks run in chatRoute before entering this method;
// GRAM checks authorship and message/chat ownership again for every mutation.
func (s *Server) chatMessageAction(w http.ResponseWriter, r *http.Request, chatID, action string, body Object) bool {
	if action != "edit" && action != "delete" && action != "reactions" {
		return false
	}
	base := "/api/chats/" + chatID + "/messages/"
	if action == "delete" {
		ids := array(body["messageIds"])
		if len(ids) == 0 || len(ids) > 100 {
			s.fail(w, 400, "INVALID_REQUEST", "Выберите от 1 до 100 сообщений")
			return true
		}
		for _, id := range ids {
			if !identifier.MatchString(text(id)) {
				s.fail(w, 400, "INVALID_REQUEST", "Некорректный идентификатор сообщения")
				return true
			}
		}
		scope := "me"
		if boolean(body["forAll"]) {
			scope = "all"
		}
		for _, id := range ids {
			if _, ok := s.call(w, r, http.MethodDelete, base+text(id)+"?scope="+scope, nil); !ok {
				return true
			}
		}
		s.wrap(w, 200, Object{"ok": true})
		return true
	}
	id := text(body["messageId"])
	if !identifier.MatchString(id) {
		s.fail(w, 400, "INVALID_REQUEST", "Некорректный идентификатор сообщения")
		return true
	}
	if action == "edit" {
		result, ok := s.call(w, r, http.MethodPatch, base+id, Object{"content": body["content"]})
		if ok {
			s.wrap(w, 200, Object{"ok": true, "message": s.message(object(result.data))})
		}
		return true
	}
	result, ok := s.call(w, r, http.MethodPost, base+id+"/reactions", Object{"emoji": body["emoji"]})
	if ok {
		reacted := false
		for _, item := range array(object(result.data)["reactions"]) {
			if boolean(object(item)["mine"]) {
				reacted = true
			}
		}
		s.wrap(w, 200, Object{"reacted": reacted})
	}
	return true
}
