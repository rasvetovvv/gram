package androidcompat

import (
	"net/http"
	"strings"
)

// Native ChatFolderPayload is {id,name,position}; membership travels separately as
// conversation.folderId. GRAM stores folders as {id,title,position,chat_ids} and lets
// one chat sit in several folders, so a native view shows the first one by position.

func nativeFolder(folder Object) Object {
	return Object{"id": folder["id"], "name": folder["title"], "position": number(folder["position"])}
}

// chatFolderIndex maps chat id to the first folder (GRAM returns folders ordered by position).
func chatFolderIndex(folders []any) map[string]any {
	index := map[string]any{}
	for _, value := range folders {
		folder := object(value)
		for _, chat := range array(folder["chat_ids"]) {
			if _, taken := index[text(chat)]; !taken {
				index[text(chat)] = folder["id"]
			}
		}
	}
	return index
}

// withFolders fills folderId on a conversation list. A failed folder lookup must not hide
// the chat list itself, so it degrades to "no folder" rather than an error.
func (s *Server) withFolders(r *http.Request, conversations []any) {
	res, err := s.upstreamRequest(r.Context(), http.MethodGet, "/api/chats/folders", nil, upstreamCookies(r))
	if err != nil || res.status != http.StatusOK {
		return
	}
	index := chatFolderIndex(array(res.data))
	for _, value := range conversations {
		conversation := object(value)
		if folder, found := index[text(conversation["id"])]; found {
			conversation["folderId"] = folder
		}
	}
}

func (s *Server) folderRoute(w http.ResponseWriter, r *http.Request, path string, body Object) bool {
	const base = "/api/social/messages/folders"
	if path == base && r.Method == http.MethodGet {
		res, ok := s.call(w, r, http.MethodGet, "/api/chats/folders", nil)
		if ok {
			folders := []any{}
			for _, value := range array(res.data) {
				folders = append(folders, nativeFolder(object(value)))
			}
			s.wrap(w, http.StatusOK, Object{"folders": folders})
		}
		return true
	}
	if path == base && r.Method == http.MethodPost {
		name, valid := body["name"].(string)
		if !valid || strings.TrimSpace(name) == "" {
			s.fail(w, http.StatusBadRequest, "INVALID_REQUEST", "Укажите название папки")
			return true
		}
		res, ok := s.call(w, r, http.MethodPost, "/api/chats/folders", Object{"title": name})
		if ok {
			s.wrap(w, http.StatusOK, Object{"folder": nativeFolder(object(res.data))})
		}
		return true
	}
	if !strings.HasPrefix(path, base+"/") {
		return false
	}
	id := strings.TrimPrefix(path, base+"/")
	if id == "reorder" && r.Method == http.MethodPatch {
		// GRAM has no reorder operation yet; answering success would be a lie.
		s.fail(w, http.StatusNotImplemented, "NOT_IMPLEMENTED", "Порядок папок пока меняется только на сайте GRAM")
		return true
	}
	if !identifier.MatchString(id) {
		s.fail(w, http.StatusBadRequest, "INVALID_REQUEST", "Некорректная папка")
		return true
	}
	switch r.Method {
	case http.MethodDelete:
		if _, ok := s.call(w, r, http.MethodDelete, "/api/chats/folders/"+id, nil); ok {
			s.wrap(w, http.StatusOK, Object{"ok": true})
		}
	case http.MethodPatch:
		s.fail(w, http.StatusNotImplemented, "NOT_IMPLEMENTED", "Переименование папок пока недоступно в GRAM")
	default:
		s.fail(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Действие с папкой не поддерживается")
	}
	return true
}

// assignChatFolder applies the native single-folder choice. Native has exactly one folder
// per chat, so choosing a folder is a move: the chat is added to the target first (the API
// checks ownership and membership), and only then removed from its other folders, so the
// next list load shows the folder the user chose. null takes the chat out of every folder.
// It returns the folder the native client should now show.
func (s *Server) assignChatFolder(w http.ResponseWriter, r *http.Request, chatID string, value any) (*http.Request, any, bool) {
	target := ""
	if value != nil {
		folder, valid := value.(string)
		if !valid || !identifier.MatchString(folder) {
			s.fail(w, http.StatusBadRequest, "INVALID_REQUEST", "Некорректная папка")
			return r, nil, false
		}
		res, ok := s.call(w, r, http.MethodPut, "/api/chats/folders/"+folder+"/chats/"+chatID, nil)
		if !ok {
			return r, nil, false
		}
		r, target = withRefreshedCookies(r, res.cookies), folder
	}
	res, ok := s.call(w, r, http.MethodGet, "/api/chats/folders", nil)
	if !ok {
		return r, nil, false
	}
	r = withRefreshedCookies(r, res.cookies)
	for _, entry := range array(res.data) {
		folder := object(entry)
		if strings.EqualFold(text(folder["id"]), target) {
			continue
		}
		for _, chat := range array(folder["chat_ids"]) {
			if !strings.EqualFold(text(chat), chatID) {
				continue
			}
			removed, ok := s.call(w, r, http.MethodDelete, "/api/chats/folders/"+text(folder["id"])+"/chats/"+chatID, nil)
			if !ok {
				return r, nil, false
			}
			r = withRefreshedCookies(r, removed.cookies)
		}
	}
	if target == "" {
		return r, nil, true
	}
	return r, target, true
}
