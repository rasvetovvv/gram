package androidcompat

import (
	"net/http"
	"net/url"
	"strings"
)

// Preview renders a fixed catalog of badge identifiers. Send an equivalent only
// when the actual GRAM badge or mark carries that meaning.
var profileBadgeIDs = map[string]string{
	"official": "official_verified", "maker": "official_developer", "sponsor": "official_sponsor",
	"og": "status_og", "early": "status_og", "night_player": "ach_night_player",
	"sniper": "ach_sniper", "legend": "level_legend",
}

var profileMarkIDs = map[string]string{
	"breeze": "meme_air", "messenger": "meme_telegram", "crown": "meme_best", "gem": "meme_aesthete",
	"hundred": "meme_real", "alien": "meme_alien", "heart": "meme_kind", "snow": "meme_cold",
	"mask": "meme_anon", "camera": "theme_photographer", "leaf": "theme_ecologist",
	"airplane": "theme_traveler", "book": "theme_writer", "dumbbell": "theme_athlete",
	"chef": "theme_chef", "flask": "theme_scientist", "brain": "theme_thinker",
	"coin": "theme_crypto",
	// The rest of the website's marks are added to the app by patch-site-name-marks.ps1.
	"skull": "gram_skull", "flame": "gram_flame", "bolt": "gram_bolt", "ghost": "gram_ghost",
	"trophy": "gram_trophy", "cat": "gram_cat", "frog": "gram_frog", "sigma": "gram_sigma", "nerd": "gram_nerd",
	"eye": "gram_eye", "rocket": "gram_rocket", "money": "gram_money", "sparkles": "gram_sparkles",
	"smile": "gram_smile", "code": "gram_code", "gamepad": "gram_gamepad", "music": "gram_music",
	"palette": "gram_palette", "film": "gram_film", "paw": "gram_paw", "coffee": "gram_coffee",
}

func verificationBadge(user Object) string {
	if boolean(user["is_verified"]) || boolean(user["verified"]) {
		// The website draws one mark for every verified account (VerifiedMark, #3390ec scallop)
		// and explains it as confirmed by GRAM. In the app that is VERIFIED: the same
		// unix_badge_verified drawable, and bl/q5 then shows "Аккаунт подтверждён представителями
		// GRAM как официальный." under the profile. BLUE is a different, plain tick.
		return "VERIFIED"
	}
	// Preview's author/profile serializers require a non-null badge identifier.
	// A single null author badge makes the entire mixed feed fail to decode.
	return "NONE"
}

func profileBadges(user Object) ([]any, []any, int64) {
	badges, marks := []any{}, []any{}
	seen := map[string]bool{}
	var points int64
	for _, entry := range array(user["badges"]) {
		badge := object(entry)
		if badge["visible_in_profile"] == false {
			continue
		}
		points += integer(badge["points"])
		id := profileBadgeIDs[text(badge["slug"])]
		if id != "" && !seen[id] {
			badges = append(badges, id)
			seen[id] = true
		}
	}
	for _, name := range array(user["name_marks"]) {
		id := profileMarkIDs[text(name)]
		if id != "" && !seen[id] {
			marks = append(marks, id)
			seen[id] = true
		}
	}
	return badges, marks, points
}

// Matches the palette already used by the GRAM web profile.
var coverColors = map[string][2]string{
	"platinum": {"#d1d5db", "#a1a7b3"}, "champagne": {"#f0e2be", "#d8c9a3"},
	"ice_blue": {"#9fd4ff", "#4aa8ff"}, "blue": {"#8fa2ff", "#4a63ff"},
	"violet": {"#d3c2ff", "#a984ff"}, "cyan": {"#8ce8db", "#33ccb8"},
	"emerald": {"#a7ebb5", "#5fd97a"}, "pink": {"#ff9dcb", "#ff58a6"},
	"orange": {"#ffc184", "#ff9430"}, "gold": {"#ffe89c", "#ffd24b"}, "red": {"#ff97a3", "#ff5468"},
}

func (s *Server) profileCover(user Object) any {
	if cover := text(user["cover_url"]); cover != "" {
		kind := "image"
		if parsed, err := url.Parse(cover); err == nil {
			lower := strings.ToLower(parsed.Path)
			if strings.HasSuffix(lower, ".mp4") || strings.HasSuffix(lower, ".webm") {
				kind = "video"
			}
		}
		return Object{"type": kind, "url": s.absolute(cover)}
	}
	colors, ok := coverColors[text(user["profile_color"])]
	if ok && (text(user["profile_tint"]) == "card" || text(user["profile_tint"]) == "strip" || text(user["profile_layout"]) == "telegram") {
		// APK maps a gradient cover through `preset`; the two colour fields are
		// consumed only by gift covers. Without a preset the native mapper drops it.
		prefix := "c-"
		if text(user["profile_tint"]) == "strip" || text(user["profile_layout"]) == "telegram" {
			prefix = "g-"
		}
		nativeColor := map[string]string{"platinum": "gray", "champagne": "amber", "ice_blue": "blue", "blue": "blue", "violet": "violet", "cyan": "cyan", "emerald": "emerald", "pink": "pink", "orange": "orange", "gold": "amber", "red": "red"}[text(user["profile_color"])]
		return Object{"type": "gradient", "preset": prefix + nativeColor, "gradientFrom": colors[0], "gradientTo": colors[1]}
	}
	return nil
}

func (s *Server) profileGifts(user Object) ([]any, Object) {
	showcase := []any{}
	layout := Object{}
	added := map[string]bool{}
	add := func(gift Object) string {
		id := text(gift["id"])
		if id != "" && !added[id] {
			card := s.gift(gift)
			for _, name := range []string{"modelPngUrl", "previewImage", "templateImageUrl"} {
				card[name] = s.giftPreviewPNG(card[name])
			}
			showcase = append(showcase, card)
			added[id] = true
		}
		return id
	}
	for _, gift := range array(user["cover_gifts"]) {
		add(object(gift))
	}
	for _, value := range array(user["stickers"]) {
		sticker := object(value)
		if id := add(object(sticker["gift"])); id != "" {
			layout[id] = Object{"x": sticker["x"], "y": sticker["y"], "s": sticker["scale"], "r": sticker["rotation"]}
		}
	}
	return showcase, layout
}

func (s *Server) statusGift(value any) any {
	gift := object(value)
	id := text(gift["id"])
	if id == "" {
		return nil
	}
	card := s.gift(gift)
	return Object{
		"id": id, "title": card["title"], "numericId": card["numericId"], "templateSlug": card["templateSlug"],
		"modelPngUrl": s.giftPreviewPNG(card["modelPngUrl"]), "modelLottieUrl": card["modelLottieUrl"],
		"templateImageUrl": s.giftPreviewPNG(card["templateImageUrl"]),
	}
}

func (s *Server) readProfile(w http.ResponseWriter, r *http.Request, target string) {
	res, ok := s.call(w, r, http.MethodGet, target, nil)
	if !ok {
		return
	}
	user := object(res.data)
	profile := s.profile(user)
	if name := text(user["username"]); name != "" {
		profile["organization"] = s.userOrganization(r, mergeCookies(upstreamCookies(r), res.cookies), name)
	}
	if boolean(user["is_me"]) {
		// The native privacy form starts from these; defaults would be saved back as changes.
		settings, err := s.upstreamRequest(r.Context(), http.MethodGet, "/api/users/me/settings", nil,
			mergeCookies(upstreamCookies(r), res.cookies))
		if err != nil || settings.status != http.StatusOK {
			s.fail(w, http.StatusBadGateway, "UPSTREAM_UNAVAILABLE", "Не удалось загрузить настройки профиля")
			return
		}
		v := object(settings.data)
		profile["hideReadTime"] = boolean(v["ghost_read"])
		profile["messagePolicy"] = strings.ToUpper(text(v["who_can_message"]))
		profile["groupInvitePolicy"] = strings.ToUpper(text(v["who_can_add_to_groups"]))
		profile["isPrivate"] = boolean(v["private_account"])
		profile["showOnlineStatus"] = boolean(v["show_online"])
		profile["emojiStatus"] = v["status_emoji"]
		prefs, err := s.upstreamRequest(r.Context(), http.MethodGet, "/api/users/me/preferences", nil,
			mergeCookies(upstreamCookies(r), res.cookies))
		if err != nil || prefs.status != http.StatusOK {
			s.fail(w, http.StatusBadGateway, "UPSTREAM_UNAVAILABLE", "Не удалось загрузить настройки профиля")
			return
		}
		profile["screenshotAlertEnabled"] = boolean(object(prefs.data)["screenshot_alerts"])
		if language := text(object(prefs.data)["language"]); language != "" {
			profile["language"] = language
		}
	} else if name := text(user["username"]); name != "" {
		mute, err := s.upstreamRequest(r.Context(), http.MethodGet, "/api/users/"+url.PathEscape(name)+"/notification-mute", nil,
			mergeCookies(upstreamCookies(r), res.cookies))
		if err == nil && mute.status == http.StatusOK {
			profile["notificationsMutedByViewer"] = boolean(object(mute.data)["muted"])
		}
	}
	if profile["statusGift"] == nil {
		profile["statusGift"] = s.statusGift(user["featured_gift"])
	}
	// GRAM web shows the best visible collectible when neither slot was chosen.
	// Keep this fallback in the full profile, where the web client also uses it.
	if profile["statusGift"] == nil && boolean(user["can_view_content"]) {
		owner := text(user["username"])
		if owner != "" {
			gifts, err := s.upstreamRequest(r.Context(), http.MethodGet, "/api/gifts?owner="+url.QueryEscape(owner),
				nil, mergeCookies(upstreamCookies(r), res.cookies))
			if err == nil && gifts.status == http.StatusOK {
				profile["statusGift"] = s.statusGift(highestRankedGift(array(gifts.data)))
			}
		}
	}
	s.wrap(w, http.StatusOK, Object{"profile": profile})
}
