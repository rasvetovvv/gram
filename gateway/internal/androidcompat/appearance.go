package androidcompat

import (
	"net/http"
	"regexp"
	"strings"
)

var hexColor = regexp.MustCompile(`^#[0-9a-f]{6}$`)
var isoDate = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}(T.*)?$`)

type appearanceField struct {
	preview  string
	gram     string
	fallback string
	choices  map[string]string // GRAM slug to Preview identifier.
}

func sharedAppearance(values ...string) map[string]string {
	choices := make(map[string]string, len(values))
	for _, value := range values {
		choices[value] = strings.ToUpper(value)
	}
	return choices
}

var palette = appearanceField{"profilePalette", "profile_color", "default",
	sharedAppearance("default", "platinum", "champagne", "ice_blue", "blue", "violet", "cyan", "emerald", "pink", "orange", "gold", "red")}

var profileAppearance = []appearanceField{
	// Every native face (yi.x8) has a GRAM value, and the website's pixel/stalinist/wetpaint
	// are in the app since patch-site-fonts.ps1 (older builds fall back to the default face).
	{"font", "name_font", "default", map[string]string{"default": "DEFAULT", "literata": "LITERATA", "comfortaa": "COMFORTAA",
		"unbounded": "UNBOUNDED", "caveat": "CAVEAT", "onest": "ONEST", "golos": "GOLOS", "geologica": "GEOLOGICA",
		"manrope": "MANROPE", "montserrat_alt": "MONTSERRAT_ALTERNATES", "cormorant": "CORMORANT_GARAMOND",
		"playfair": "PLAYFAIR_DISPLAY", "yeseva": "YESEVA", "russo": "RUSSO_ONE", "oswald": "OSWALD",
		"poiret": "POIRET_ONE", "lobster": "LOBSTER", "marck": "MARCK_SCRIPT", "bad_script": "BAD_SCRIPT",
		"pixel": "PIXEL", "stalinist": "STALINIST", "wetpaint": "WETPAINT"}},
	{"nameEffect", "name_effect", "none", sharedAppearance("none", "shimmer", "rainbow", "gold", "neon")},
	{"effect", "profile_effect", "none", map[string]string{"none": "NONE", "snow": "SNOW", "rain": "RAIN",
		"stars": "STARFIELD", "fireflies": "FIREFLIES", "embers": "EMBERS", "sakura": "SAKURA", "hearts": "HEARTS",
		"confetti": "CONFETTI", "bubbles": "BUBBLES", "aurora": "AURORA_SKY", "ripple": "WAVE_RIPPLE",
		"sweep": "LIGHT_SWEEP", "sparkle": "SPARKLE_DRIFT", "blueprint": "BLUEPRINT"}},
	{"trail", "profile_trail", "none", map[string]string{"none": "NONE", "petals": "SAKURA",
		"hearts": "HEARTS", "sparks": "SPARKS", "confetti": "CONFETTI", "snow": "SNOW", "bubbles": "BUBBLES"}},
	{"frame", "avatar_ring", "none", map[string]string{"none": "NONE", "neon": "SOFT_NEON", "double": "DOUBLE_LINE",
		"bezel": "BEZEL", "segments": "SEGMENTS", "comet": "COMET", "viewfinder": "VIEWFINDER", "dotted": "DOTTED",
		"aurora": "AURORA_RING", "nitro": "NITRO_WAVE", "chrome": "CHROME_FLOW", "pixel_pulse": "PIXEL_PULSE",
		"dashed": "DASHED"}},
	{"cardFrame", "card_frame", "none", map[string]string{"none": "NONE", "baguette": "GILDED",
		"vine": "VINE", "frost": "FROST", "circuit": "CIRCUIT", "pixel": "PIXEL", "neon": "NEON",
		"gold": "GOLD", "blueprint": "BLUEPRINT"}},
	{"cardTheme", "card_pattern", "none", map[string]string{"none": "NONE", "grid": "GRID",
		"dots": "DOTS", "flow": "WAVE", "aurora": "AURORA", "plate": "PLATE"}},
	{"nameplate", "name_plate", "none", map[string]string{"none": "NONE", "line": "UNDERLINE",
		"plate": "PLATE", "engraved": "ETCH"}},
	{"decoration", "profile_decoration", "none", map[string]string{"none": "NONE", "sakura_wreath": "SAKURA_WREATH",
		"flame": "FLAME", "storm": "STORM", "crown": "CROWN", "orbit": "ORBIT", "hearts": "HEARTS", "cat_ears": "CAT_EARS"}},
}

func (field appearanceField) render(value any) string {
	// The website's static glow and the native neon treatment share a display
	// equivalent; preserve the website choice when the full native form saves.
	if field.gram == "name_effect" && text(value) == "glow" {
		return "NEON"
	}
	// The website's flow (the palette's two colours running through the letters) is what the
	// app calls Shimmer, «Перелив палитры»: a moving gradient of the profile colour (ci/x2.d).
	if field.gram == "name_effect" && text(value) == "flow" {
		return "SHIMMER"
	}
	// The website's winter frame is the app's Frost: the same icy edge and snowflakes.
	if field.gram == "card_frame" && text(value) == "winter" {
		return "FROST"
	}
	if field.gram == "avatar_ring" && text(value) == "spin" {
		return "ORBIT_SATELLITE"
	}
	if translated, ok := field.choices[text(value)]; ok {
		return translated
	}
	return field.choices[field.fallback]
}

func (field appearanceField) apply(payload Object, current Object, value any) bool {
	if value == nil {
		return true
	}
	previewValue := strings.TrimSpace(text(value))
	if strings.EqualFold(previewValue, field.render(current[field.gram])) {
		return true
	}
	if field.gram == "avatar_ring" && strings.EqualFold(previewValue, "ORBIT_SATELLITE") {
		payload[field.gram] = "spin"
		return true
	}
	for slug, native := range field.choices {
		if !strings.EqualFold(previewValue, native) {
			continue
		}
		// Preview sends the whole style object. Its fallback for an option it cannot
		// render must not replace the website's stored choice as a side effect of a save.
		saved := text(current[field.gram])
		if slug == field.fallback && saved != "" && field.choices[saved] == "" {
			return true
		}
		if saved != slug {
			payload[field.gram] = slug
		}
		return true
	}
	return false
}

// seasonRings are website rings with fixed colours. The app's studio frames are tinted with
// the profile colour, so these go out as season frames (cosmetics/frame_s0_<ring>.webp, drawn
// untinted around the avatar from profile.cosmetics.frame; make-ring-assets.py). The native
// style frame stays NONE for them, which a native save treats as "unchanged".
var seasonRings = map[string]bool{"rainbow": true, "gold": true, "laurel": true}

func ringCosmetics(user Object) any {
	ring := text(user["avatar_ring"])
	if !seasonRings[ring] {
		return nil
	}
	return Object{"owned": []any{}, "frame": "frame_s0_" + ring}
}

func renderProfileStyle(user Object) Object {
	style := Object{}
	for _, field := range profileAppearance {
		style[field.preview] = field.render(user[field.gram])
	}
	if from, to := text(user["theme_from"]), text(user["theme_to"]); from != "" && to != "" {
		style["themeFrom"], style["themeTo"] = from, to
	} else if colors, ok := coverColors[text(user["profile_color"])]; ok {
		style["themeFrom"], style["themeTo"] = colors[0], colors[1]
	}
	return style
}

// applyProfileTheme stores what the native colour picker sent. The form re-sends the rendered
// colours on every save, so unchanged colours are no change; the palette's own colours clear a
// custom pair; anything else is a custom pair (GRAM checks Premium).
func applyProfileTheme(payload, current Object, style Object) bool {
	from, to := strings.ToLower(text(style["themeFrom"])), strings.ToLower(text(style["themeTo"]))
	if from == "" && to == "" {
		return true
	}
	if !hexColor.MatchString(from) || !hexColor.MatchString(to) {
		return false
	}
	rendered := renderProfileStyle(current)
	if strings.EqualFold(from, text(rendered["themeFrom"])) && strings.EqualFold(to, text(rendered["themeTo"])) {
		return true
	}
	slug := text(current["profile_color"])
	if chosen := text(payload["profile_color"]); chosen != "" {
		slug = chosen
	}
	if matchesProfileTheme(style, slug) {
		if text(current["theme_from"]) != "" || text(current["theme_to"]) != "" {
			payload["theme_from"], payload["theme_to"] = nil, nil
		}
		return true
	}
	payload["theme_from"], payload["theme_to"] = from, to
	return true
}

// Native forms send the complete rendered style even when only bio changes.
// Accept the derived web palette but never silently discard custom colours.
func matchesProfileTheme(style Object, slug string) bool {
	from, to := text(style["themeFrom"]), text(style["themeTo"])
	if from == "" && to == "" {
		return true
	}
	colors, ok := coverColors[slug]
	return ok && strings.EqualFold(from, colors[0]) && strings.EqualFold(to, colors[1])
}

func (s *Server) updateAccountProfile(w http.ResponseWriter, r *http.Request, body Object) {
	payload := Object{}
	for from, to := range map[string]string{"username": "username", "displayName": "display_name", "bio": "bio",
		"location": "location", "website": "website_url", "birthDate": "birthday",
		"avatarUrl": "avatar_url", "coverUrl": "cover_url", "interests": "interests", "usernameAliases": "related_usernames"} {
		if value, found := body[from]; found {
			if raw, isText := value.(string); isText {
				// The native form sends every field on every save, with "" for an empty one.
				// For these, "" means "not set": GRAM refuses "" as a date, which used to make
				// the whole save fail, nickname change included.
				if strings.TrimSpace(raw) == "" && (from == "birthDate" || from == "location" || from == "website" || from == "avatarUrl" || from == "coverUrl") {
					value = nil
				} else if from == "avatarUrl" || from == "coverUrl" {
					// Echoed back absolute by the native form; keep GRAM's stored form.
					value = s.stored(raw)
				} else if from == "birthDate" {
					date := strings.TrimSpace(raw)
					if !isoDate.MatchString(date) {
						s.fail(w, http.StatusUnprocessableEntity, "INVALID_BIRTHDAY", "Дата рождения указывается как ГГГГ-ММ-ДД")
						return
					}
					value = date[:10]
				}
			}
			payload[to] = value
		}
	}
	var links []Object
	_, linksSent := body["links"]
	if value := body["links"]; value != nil {
		rows, valid := value.([]any)
		// Up to 12 profile links plus the Telegram and GitHub chips.
		if !valid || len(rows) > 12+len(accountLinkFields) {
			s.fail(w, http.StatusUnprocessableEntity, "INVALID_PROFILE_LINKS", "В профиле может быть до 12 ссылок")
			return
		}
		for _, row := range rows {
			entry, valid := row.(map[string]any)
			if !valid {
				s.fail(w, http.StatusUnprocessableEntity, "INVALID_PROFILE_LINKS", "Проверьте ссылки профиля")
				return
			}
			address, valid := entry["url"].(string)
			label, labelValid := entry["label"].(string)
			if !valid || (entry["label"] != nil && !labelValid) {
				s.fail(w, http.StatusUnprocessableEntity, "INVALID_PROFILE_LINKS", "Укажите адрес и название ссылки")
				return
			}
			links = append(links, Object{"url": strings.TrimSpace(address), "label": label})
		}
	}
	style := object(body["profileStyle"])
	_, music := body["profileMusic"]
	_, badges := body["selfBadges"]
	_, cover := body["profileCover"]
	if body["profilePalette"] != nil || len(style) > 0 || music || badges || cover || linksSent {
		res, ok := s.call(w, r, http.MethodGet, "/api/users/me", nil)
		if !ok {
			return
		}
		r = withRefreshedCookies(r, res.cookies)
		current := object(res.data)
		if linksSent {
			// URL normalization and Premium limits remain enforced by the common API.
			applyProfileLinks(payload, current, links)
		}
		if !s.applyProfileExtras(w, payload, current, body) {
			return
		}
		if !palette.apply(payload, current, body["profilePalette"]) {
			s.fail(w, http.StatusUnprocessableEntity, "NOT_SUPPORTED", "Эта палитра пока недоступна в GRAM")
			return
		}
		if !applyProfileTheme(payload, current, style) {
			s.fail(w, http.StatusUnprocessableEntity, "INVALID_THEME", "Цвета темы задаются как #RRGGBB")
			return
		}
		for _, field := range profileAppearance {
			if !field.apply(payload, current, style[field.preview]) {
				s.fail(w, http.StatusUnprocessableEntity, "NOT_SUPPORTED", "Этот вариант оформления пока недоступен в GRAM")
				return
			}
		}
		if len(payload) == 0 {
			s.wrap(w, http.StatusOK, Object{"ok": true, "profile": s.profile(current)})
			return
		}
	}
	res, ok := s.call(w, r, http.MethodPatch, "/api/users/me", payload)
	if ok {
		s.wrap(w, http.StatusOK, Object{"ok": true, "profile": s.profile(object(res.data))})
	}
}
