package androidcompat

import (
	"net/http"
	"strings"
)

// Native profile save (a.K) sends the whole profile each time. The fields below are
// written to GRAM only when they actually differ from what this adapter rendered, so
// re-sending an unchanged profile never rewrites or narrows website choices.

// profileMusic renders GRAM's profile song. The website plays profile_song_url in an
// <audio> element, so the same URL is the native audioUrl as well as the external link.
func (s *Server) profileMusic(user Object) any {
	title, address := text(user["profile_song_title"]), text(user["profile_song_url"])
	if title == "" && address == "" {
		return nil
	}
	return Object{"id": "gram-profile-song", "title": title, "artist": user["profile_song_artist"],
		"audioUrl": s.absolute(address), "externalUrl": s.absolute(address)}
}

// stored converts a URL the adapter made absolute back to what GRAM stores.
func (s *Server) stored(raw string) string {
	if strings.HasPrefix(raw, s.publicOrigin+"/") {
		return strings.TrimPrefix(raw, s.publicOrigin)
	}
	return raw
}

func optionalString(value any) (string, bool) {
	if value == nil {
		return "", true
	}
	v, ok := value.(string)
	return v, ok
}

func (s *Server) applyProfileMusic(payload, current Object, value any) (string, bool) {
	if value == nil {
		if s.profileMusic(current) != nil {
			payload["profile_song_title"], payload["profile_song_artist"], payload["profile_song_url"] = nil, nil, nil
		}
		return "", true
	}
	music, valid := value.(map[string]any)
	if !valid {
		return "Проверьте музыку профиля", false
	}
	title, okTitle := optionalString(music["title"])
	artist, okArtist := optionalString(music["artist"])
	audio, okAudio := optionalString(music["audioUrl"])
	external, okExternal := optionalString(music["externalUrl"])
	if !okTitle || !okArtist || !okAudio || !okExternal {
		return "Проверьте музыку профиля", false
	}
	address := audio
	if address == "" {
		address = external
	}
	if strings.TrimSpace(title) == "" || address == "" {
		return "Укажите название и ссылку на трек", false
	}
	if embed := text(music["embedUrl"]); embed != "" || text(music["provider"]) == "tiktok" {
		// GRAM plays one direct audio URL; a provider embed would be saved as a broken song.
		return "Музыка из этого сервиса пока недоступна в GRAM", false
	}
	if rendered := object(s.profileMusic(current)); len(rendered) > 0 && rendered["title"] == title &&
		text(rendered["artist"]) == artist && rendered["audioUrl"] == s.absolute(address) {
		return "", true
	}
	// Keep the URL the user gave; only an echo of the adapter's own rendering of the
	// stored song keeps GRAM's stored form.
	if saved := text(current["profile_song_url"]); saved != "" && address == s.absolute(saved) {
		address = saved
	}
	payload["profile_song_title"], payload["profile_song_url"] = title, address
	payload["profile_song_artist"] = nil
	if strings.TrimSpace(artist) != "" {
		payload["profile_song_artist"] = artist
	}
	return "", true
}

// applySelfBadges maps native self badges back to GRAM name marks. Marks the native
// catalog cannot show are invisible in Preview, so they are kept rather than dropped.
func applySelfBadges(payload, current Object, value any) (string, bool) {
	if value == nil {
		value = []any{}
	}
	rows, valid := value.([]any)
	if !valid {
		return "Проверьте значки профиля", false
	}
	reverse := map[string]string{}
	for mark, native := range profileMarkIDs {
		reverse[native] = mark
	}
	marks := []any{}
	seen := map[string]bool{}
	for _, row := range rows {
		mark, known := reverse[text(row)]
		if !known {
			return "Этот значок пока недоступен в GRAM", false
		}
		if !seen[mark] {
			marks = append(marks, mark)
			seen[mark] = true
		}
	}
	saved := array(current["name_marks"])
	for _, mark := range saved {
		if _, shown := profileMarkIDs[text(mark)]; !shown && !seen[text(mark)] {
			marks = append(marks, mark)
			seen[text(mark)] = true
		}
	}
	if len(marks) == len(saved) {
		same := true
		for i := range marks {
			if text(marks[i]) != text(saved[i]) {
				same = false
				break
			}
		}
		if same {
			return "", true
		}
	}
	// Premium limits on the number of marks stay with the API.
	payload["name_marks"] = marks
	return "", true
}

// applyProfileCover accepts what GRAM can store: an uploaded image (or its removal).
// A cover derived from the palette changes with the palette; other native cover kinds
// have no GRAM storage yet and are refused rather than silently lost.
func (s *Server) applyProfileCover(payload, current Object, value any) (string, bool) {
	rendered := object(s.profileCover(current))
	if value == nil {
		if text(current["cover_url"]) != "" {
			payload["cover_url"] = nil
			return "", true
		}
		if len(rendered) > 0 {
			return "Фон из палитры меняется выбором палитры или вида профиля", false
		}
		return "", true
	}
	cover, valid := value.(map[string]any)
	if !valid {
		return "Проверьте обложку профиля", false
	}
	kind, address := text(cover["type"]), text(cover["url"])
	if kind == text(rendered["type"]) && address == text(rendered["url"]) &&
		text(cover["preset"]) == text(rendered["preset"]) {
		return "", true
	}
	if (kind == "image" || kind == "video") && address != "" && strings.HasPrefix(address, "http") {
		payload["cover_url"] = s.stored(address)
		return "", true
	}
	if kind == "gradient" && text(cover["preset"]) != "" && text(cover["preset"]) == text(rendered["preset"]) {
		return "", true
	}
	return "Такая обложка пока недоступна в GRAM; выберите фото или палитру", false
}

func (s *Server) applyProfileExtras(w http.ResponseWriter, payload, current, body Object) bool {
	type step struct {
		field string
		apply func(any) (string, bool)
	}
	steps := []step{
		{"profileMusic", func(v any) (string, bool) { return s.applyProfileMusic(payload, current, v) }},
		{"selfBadges", func(v any) (string, bool) { return applySelfBadges(payload, current, v) }},
		{"profileCover", func(v any) (string, bool) { return s.applyProfileCover(payload, current, v) }},
	}
	for _, item := range steps {
		value, found := body[item.field]
		if !found {
			continue
		}
		if message, ok := item.apply(value); !ok {
			s.fail(w, http.StatusUnprocessableEntity, "NOT_SUPPORTED", message)
			return false
		}
	}
	return true
}
