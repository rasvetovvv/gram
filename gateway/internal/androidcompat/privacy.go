package androidcompat

import (
	"net/http"
	"strings"
)

// Native privacy rules (vi.k keys, vi.n values EVERYBODY/CONTACTS/NOBODY, allow/disallow user
// lists). The app reads a rule only if its key is one of its own (RulePayload -> vi.j.a).
// GRAM keeps the same rules with exceptions in /api/users/me/privacy (api/app/native_privacy.py);
// "contacts" in the app are the people one follows in GRAM. GRAM accounts have no phone number,
// so the two phone rules stay "everybody" and cannot be changed.
var privacyRuleKeys = []string{"PHONE_NUMBER", "PHONE_SEARCH", "LAST_SEEN", "PROFILE_PHOTO", "BIO", "GIFTS", "BIRTHDAY", "CALLS", "MESSAGES"}

var privacyAudience = map[string]string{"everyone": "EVERYBODY", "following": "CONTACTS", "nobody": "NOBODY"}

func personIDs(people any) []any {
	ids := []any{}
	for _, person := range array(people) {
		if id := text(object(person)["id"]); id != "" {
			ids = append(ids, id)
		}
	}
	return ids
}

func nativePrivacyRule(key string, rule Object) Object {
	value, ok := privacyAudience[text(rule["audience"])]
	if !ok {
		value = "EVERYBODY"
	}
	return Object{"key": key, "value": value, "allowUserIds": personIDs(rule["allow"]), "disallowUserIds": personIDs(rule["deny"])}
}

func (s *Server) readPrivacyRules(w http.ResponseWriter, r *http.Request) {
	res, ok := s.call(w, r, http.MethodGet, "/api/users/me/privacy", nil)
	if !ok {
		return
	}
	saved := map[string]Object{}
	for _, entry := range array(object(res.data)["rules"]) {
		saved[text(object(entry)["rule"])] = object(entry)
	}
	rules := []any{}
	for _, key := range privacyRuleKeys {
		rules = append(rules, nativePrivacyRule(key, saved[key]))
	}
	s.wrap(w, http.StatusOK, Object{"rules": rules})
}

func (s *Server) savePrivacyRule(w http.ResponseWriter, r *http.Request, body Object) {
	key, value := strings.ToUpper(text(body["key"])), strings.ToUpper(text(body["value"]))
	audience := ""
	for slug, native := range privacyAudience {
		if native == value {
			audience = slug
		}
	}
	if audience == "" {
		s.fail(w, http.StatusUnprocessableEntity, "INVALID_PRIVACY", "Выберите, кому это видно")
		return
	}
	known := false
	for _, candidate := range privacyRuleKeys {
		known = known || candidate == key
	}
	if !known {
		s.fail(w, http.StatusUnprocessableEntity, "INVALID_PRIVACY", "Неизвестная настройка приватности")
		return
	}
	if key == "PHONE_NUMBER" || key == "PHONE_SEARCH" {
		if value != "EVERYBODY" || len(array(body["allowUserIds"])) > 0 || len(array(body["disallowUserIds"])) > 0 {
			s.fail(w, http.StatusUnprocessableEntity, "NOT_SUPPORTED", "В GRAM у аккаунта нет номера телефона")
			return
		}
		s.wrap(w, http.StatusOK, Object{"rule": nativePrivacyRule(key, Object{"audience": "everyone"})})
		return
	}
	payload := Object{"audience": audience, "allow_ids": array(body["allowUserIds"]), "deny_ids": array(body["disallowUserIds"])}
	res, ok := s.call(w, r, http.MethodPut, "/api/users/me/privacy/"+key, payload)
	if ok {
		s.wrap(w, http.StatusOK, Object{"rule": nativePrivacyRule(key, object(res.data))})
	}
}
