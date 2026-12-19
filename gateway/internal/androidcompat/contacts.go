package androidcompat

import (
	"net/http"
	"net/url"
	"strings"
)

// Native contacts (/api/contacts) are an address book of people, normally matched by phone.
// GRAM accounts have no phone numbers; the website's «Контакты» (components/contacts) is the
// people one follows, each a tap away from a chat. So the app's contacts are the same list:
// adding a contact follows the person (a request, for a closed account, as on the website),
// removing one unfollows. Phone-book import and phone lookups find nobody, and say why.
func (s *Server) contactsRoute(w http.ResponseWriter, r *http.Request, path string, body Object) bool {
	method := r.Method
	switch {
	case path == "/api/contacts" && method == http.MethodGet:
		s.listContacts(w, r)
	case path == "/api/contacts" && method == http.MethodPost:
		s.addContact(w, r, body)
	case path == "/api/contacts/import" && method == http.MethodPost:
		s.wrap(w, http.StatusOK, Object{"imported": 0, "matched": []any{}})
	case path == "/api/contacts/imported" && method == http.MethodDelete:
		s.wrap(w, http.StatusOK, Object{"removed": 0})
	case path == "/api/contacts/by-phone" || path == "/api/contacts/resolve-phone":
		s.fail(w, http.StatusNotFound, "PHONE_NOT_SUPPORTED", "В GRAM у аккаунтов нет номеров телефонов — найдите человека по нику")
	case strings.HasPrefix(path, "/api/contacts/") && method == http.MethodDelete:
		s.removeContact(w, r, strings.TrimPrefix(path, "/api/contacts/"))
	default:
		return false
	}
	return true
}

// The app's ContactPayload has non-null strings with defaults: absent values are left out.
func (s *Server) nativeContact(user Object, mutual bool) Object {
	contact := Object{"userId": text(user["id"]), "username": text(user["username"]), "firstName": user["display_name"],
		"lastName": nil, "displayName": user["display_name"], "avatarUrl": s.absolute(user["avatar_url"]),
		"verificationBadge": verificationBadge(user), "premium": boolean(user["is_premium"]), "phone": nil,
		"phoneFormatted": nil, "isOnline": boolean(user["is_online"]), "lastSeenAt": user["last_seen_at"],
		"mutual": mutual, "imported": false, "lastSeenApprox": nil}
	for key, value := range contact {
		if value == nil || value == "" {
			delete(contact, key)
		}
	}
	return contact
}

func (s *Server) listContacts(w http.ResponseWriter, r *http.Request) {
	me, ok := s.call(w, r, http.MethodGet, "/api/users/me", nil)
	if !ok {
		return
	}
	r = withRefreshedCookies(r, me.cookies)
	handle := url.PathEscape(text(object(me.data)["username"]))
	following, ok := s.call(w, r, http.MethodGet, "/api/users/"+handle+"/following", nil)
	if !ok {
		return
	}
	r = withRefreshedCookies(r, following.cookies)
	followers, ok := s.call(w, r, http.MethodGet, "/api/users/"+handle+"/followers", nil)
	if !ok {
		return
	}
	back := map[string]bool{}
	for _, entry := range array(followers.data) {
		back[text(object(entry)["id"])] = true
	}
	contacts := []any{}
	for _, entry := range array(following.data) {
		user := object(entry)
		contacts = append(contacts, s.nativeContact(user, back[text(user["id"])]))
	}
	s.wrap(w, http.StatusOK, Object{"contacts": contacts, "phonebookOnly": 0})
}

func (s *Server) addContact(w http.ResponseWriter, r *http.Request, body Object) {
	username, ok := s.usernameFor(w, r, text(body["userId"]))
	if !ok {
		return
	}
	handle := url.PathEscape(username)
	follow, ok := s.call(w, r, http.MethodPost, "/api/users/"+handle+"/follow", nil)
	if !ok {
		return
	}
	r = withRefreshedCookies(r, follow.cookies)
	profile, ok := s.call(w, r, http.MethodGet, "/api/users/"+handle, nil)
	if ok {
		// Whether they follow back is not part of a GRAM profile; the contact list computes it.
		s.wrap(w, http.StatusOK, s.nativeContact(object(profile.data), false))
	}
}

func (s *Server) removeContact(w http.ResponseWriter, r *http.Request, ref string) {
	username, ok := s.usernameFor(w, r, ref)
	if !ok {
		return
	}
	if _, ok := s.call(w, r, http.MethodDelete, "/api/users/"+url.PathEscape(username)+"/follow", nil); ok {
		s.wrap(w, http.StatusOK, Object{"ok": true})
	}
}
