package androidcompat

import (
	"cmp"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

var nonArtSlugChars = regexp.MustCompile(`[^a-z0-9]+`)
var giftSerialSuffix = regexp.MustCompile(`-[0-9]+$`)
var giftRarityRank = map[string]int{"mythic": 4, "legendary": 3, "epic": 2, "rare": 1}

func integer(value any) int64 {
	switch n := number(value).(type) {
	case int:
		return int64(n)
	case int64:
		return n
	default:
		return 0
	}
}

func artSlug(name string) string {
	return strings.Trim(nonArtSlugChars.ReplaceAllString(strings.ToLower(strings.ReplaceAll(name, "'", "")), "-"), "-")
}

func firstText(values ...any) string {
	for _, value := range values {
		if candidate := text(value); candidate != "" {
			return candidate
		}
	}
	return ""
}

func highestRankedGift(values []any) Object {
	var best Object
	for _, value := range values {
		gift := object(value)
		if text(gift["id"]) == "" || (boolean(gift["hidden_in_profile"]) && !boolean(gift["is_owned_by_me"])) {
			continue
		}
		if best == nil || compareProfileGifts(gift, best) < 0 {
			best = gift
		}
	}
	return best
}

func compareProfileGifts(a, b Object) int {
	if rarity := cmp.Compare(giftRarityRank[text(b["rarity"])], giftRarityRank[text(a["rarity"])]); rarity != 0 {
		return rarity
	}
	if value := cmp.Compare(integer(b["value_stars"]), integer(a["value_stars"])); value != 0 {
		return value
	}
	return cmp.Compare(integer(a["serial_number"]), integer(b["serial_number"]))
}

func (s *Server) gift(value Object) Object {
	design := artSlug(firstText(value["design_slug"], giftSerialSuffix.ReplaceAllString(text(value["slug"]), "")))
	model := firstText(value["model"], value["model_name"])
	pattern := firstText(value["symbol"], value["pattern"])
	upgraded := boolean(value["upgraded"])
	original, art := s.absolute(value["image_url"]), s.absolute(value["image_url"])
	var patternImage, animation any
	if design != "" {
		base := s.publicOrigin + "/api/gifts/art/"
		if original == nil {
			original = base + "original/" + design + "?ext=png&size=128"
		}
		art = original
		animation = base + "original/" + design + "?ext=tgs"
		if variant := artSlug(model); upgraded && variant != "" {
			modelURL := base + "model/" + design + "/" + variant
			art, animation = modelURL+"?ext=png&size=128", modelURL+"?ext=tgs"
		}
		if variant := artSlug(pattern); upgraded && variant != "" {
			patternImage = base + "symbol/" + design + "/" + variant + "?ext=png&size=64"
		}
	}
	kind := "REGULAR"
	if upgraded {
		kind = "UNIQUE"
	}
	g := Object{
		"id": value["id"], "numericId": number(value["serial_number"]), "serialNumber": value["serial_number"],
		"title": text(value["name"]), "templateSlug": design, "collectionSlug": design, "collectionName": value["name"],
		"previewImage": art, "modelPngUrl": art, "templateImageUrl": original, "patternImageUrl": patternImage,
		"modelLottieUrl": animation,
		"gradientFrom": value["accent"], "gradientTo": value["backdrop_edge"], "patternColor": value["pattern_color"],
		"textColor": value["text_color"], "modelName": model, "patternName": pattern, "backgroundName": value["backdrop"],
		"modelRarityTier": value["rarity"], "giftType": kind, "isUpgraded": upgraded,
		"isPinned": boolean(value["is_pinned"]), "isHidden": boolean(value["hidden_in_profile"]),
		"isOnSale": boolean(value["is_listed"]), "listingPriceStars": value["sale_price_stars"],
		"isStatusGift": text(value["showcased_as"]) == "name",
		"price": value["value_stars"], "upgradeStars": value["upgrade_price_stars"],
		"convertible": boolean(value["can_discard"]), "convertStars": value["exchange_stars"],
	}
	if supply := integer(value["edition_size"]); supply > 0 {
		g["isLimited"] = true
		g["totalSupply"] = supply
	}
	if owner := object(value["owner"]); len(owner) > 0 {
		g["ownerDisplayName"], g["ownerAvatarUrl"] = owner["display_name"], s.absolute(owner["avatar_url"])
	}
	return g
}

func (s *Server) readProfileGifts(w http.ResponseWriter, r *http.Request, username string) {
	query := r.URL.Query()
	limit, _ := strconv.Atoi(query.Get("limit"))
	if limit < 1 {
		limit = 24
	}
	limit = min(limit, 50)
	page, _ := strconv.Atoi(query.Get("page"))
	page = max(0, page)
	res, ok := s.call(w, r, http.MethodGet, "/api/gifts?owner="+url.QueryEscape(username), nil)
	if !ok {
		return
	}
	excluded := strings.Split(query.Get("exclude"), ",")
	collection := query.Get("collection")
	rows := []Object{}
	for _, item := range array(res.data) {
		gift := object(item)
		hidden, unique := boolean(gift["hidden_in_profile"]), boolean(gift["upgraded"])
		limited := integer(gift["edition_size"]) > 0
		design := firstText(gift["design_slug"], giftSerialSuffix.ReplaceAllString(text(gift["slug"]), ""))
		if hidden && !boolean(gift["is_owned_by_me"]) || (collection != "" && collection != design) {
			continue
		}
		if (hidden && slices.Contains(excluded, "hidden")) || (!hidden && slices.Contains(excluded, "displayed")) ||
			(unique && slices.Contains(excluded, "unique")) || (limited && slices.Contains(excluded, "limited")) ||
			(!limited && slices.Contains(excluded, "unlimited")) ||
			(!unique && boolean(gift["can_upgrade"]) && slices.Contains(excluded, "upgradable")) {
			continue
		}
		rows = append(rows, gift)
	}
	if query.Get("sort") == "value" {
		slices.SortStableFunc(rows, func(a, b Object) int {
			return cmp.Compare(integer(b["value_stars"]), integer(a["value_stars"]))
		})
	}
	cards := []any{}
	end := 0
	if page <= len(rows)/limit {
		start := page * limit
		end = min(start+limit, len(rows))
		for _, row := range rows[start:end] {
			cards = append(cards, s.gift(row))
		}
	}
	s.wrap(w, http.StatusOK, Object{"gifts": cards, "page": page, "hasMore": len(cards) > 0 && end < len(rows)})
}

func (s *Server) giftDetailsRoute(w http.ResponseWriter, r *http.Request, id string) bool {
	if !identifier.MatchString(id) {
		return false
	}
	res, ok := s.call(w, r, http.MethodGet, "/api/gifts/"+id, nil)
	if !ok {
		return true
	}
	value := object(res.data)
	if boolean(value["hidden_in_profile"]) && !boolean(value["is_owned_by_me"]) {
		s.fail(w, http.StatusNotFound, "NOT_FOUND", "Подарок не найден")
		return true
	}
	g := s.gift(value)
	g["owner"], g["sentByUser"] = s.giftUser(value["owner"]), s.giftUser(value["sender"])
	g["sentAt"], g["giftMessage"], g["isAnonymous"] = value["received_at"], value["message"], boolean(value["sender_hidden"])
	g["auctionId"] = value["auction_id"]
	g["value"] = Object{"valueStars": value["value_stars"], "listedFloorStars": value["sale_price_stars"]}
	s.wrap(w, http.StatusOK, Object{"gift": g})
	return true
}

func (s *Server) toggleStatusGift(w http.ResponseWriter, r *http.Request, id string) {
	if !identifier.MatchString(id) {
		s.fail(w, http.StatusBadRequest, "INVALID_REQUEST", "Некорректный подарок")
		return
	}
	res, ok := s.call(w, r, http.MethodGet, "/api/users/me", nil)
	if !ok {
		return
	}
	r = withRefreshedCookies(r, res.cookies)
	active := text(object(object(res.data)["name_gift"])["id"]) != id
	var selected any
	if active {
		// Check the gift's visibility before GRAM verifies ownership and Premium on write.
		gift, ok := s.call(w, r, http.MethodGet, "/api/gifts/"+id, nil)
		if !ok {
			return
		}
		if !boolean(object(gift.data)["is_owned_by_me"]) || boolean(object(gift.data)["hidden_in_profile"]) {
			s.fail(w, http.StatusForbidden, "FORBIDDEN", "Для статуса выберите свой видимый подарок")
			return
		}
		r = withRefreshedCookies(r, gift.cookies)
		selected = id
	}
	saved, ok := s.call(w, r, http.MethodPatch, "/api/users/me/showcase", Object{"name_gift_id": selected})
	if ok {
		chosen := text(object(object(saved.data)["name_gift"])["id"]) == id
		s.wrap(w, http.StatusOK, Object{"ok": true, "isStatusGift": chosen})
	}
}

func (s *Server) giftUser(value any) any {
	user := object(value)
	if len(user) == 0 {
		return nil
	}
	return Object{"id": user["id"], "username": user["username"], "displayName": user["display_name"], "avatarUrl": s.absolute(user["avatar_url"])}
}
