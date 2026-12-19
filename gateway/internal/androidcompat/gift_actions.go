package androidcompat

import (
	"encoding/json"
	"net/http"
	"net/url"
	"strings"
)

func (s *Server) giftActionRoute(w http.ResponseWriter, r *http.Request, path string, body Object) bool {
	if !strings.HasPrefix(path, "/api/social/gifts/") {
		return false
	}
	parts := strings.Split(strings.TrimPrefix(path, "/api/social/gifts/"), "/")
	if len(parts) != 2 || !identifier.MatchString(parts[0]) {
		return false
	}
	id, action := parts[0], parts[1]
	target := "/api/gifts/" + id
	if action == "upgrade" && r.Method == http.MethodGet {
		s.giftUpgradePreview(w, r, id)
		return true
	}
	var method, upstream string
	var payload any
	switch {
	case action == "upgrade" && r.Method == http.MethodPost:
		method, upstream = http.MethodPost, target+"/upgrade"
		if keep, exists := body["keepOriginalDetails"]; exists {
			if _, ok := keep.(bool); !ok {
				s.fail(w, http.StatusBadRequest, "INVALID_REQUEST", "Некорректные параметры улучшения")
				return true
			}
			payload = Object{"keep_original_details": keep}
		}
	case action == "pin" && r.Method == http.MethodPost:
		pinned, ok := body["isPinned"].(bool)
		if !ok {
			s.fail(w, http.StatusBadRequest, "INVALID_REQUEST", "Укажите состояние закрепления")
			return true
		}
		method, upstream = http.MethodDelete, target+"/pin"
		if pinned {
			method = http.MethodPost
		}
	case action == "visibility" && r.Method == http.MethodPost:
		hidden, ok := body["hidden"].(bool)
		if !ok {
			s.fail(w, http.StatusBadRequest, "INVALID_REQUEST", "Укажите видимость подарка")
			return true
		}
		method, upstream, payload = http.MethodPatch, target+"/visibility", Object{"hidden": hidden}
	case action == "sell" && (r.Method == http.MethodPost || r.Method == http.MethodDelete):
		// Native H2 sends POST {starsAmount}; DELETE (no body) withdraws the listing.
		// GRAM reads price_stars=null as "withdraw", so a POST without a valid
		// price must never reach the API: it would unlist the gift and report success.
		var price any
		if r.Method == http.MethodPost {
			amount, ok := listingPrice(body)
			if !ok {
				s.fail(w, http.StatusBadRequest, "INVALID_PRICE", "Укажите цену продажи в Stars")
				return true
			}
			price = amount
		}
		method, upstream, payload = http.MethodPut, target+"/listing", Object{"price_stars": price}
	case action == "transfer" && r.Method == http.MethodPost:
		method, upstream, payload = http.MethodPost, target+"/transfer", Object{"to_username": body["toUsername"]}
	default:
		return false
	}
	res, ok := s.call(w, r, method, upstream, payload)
	if !ok {
		return true
	}
	data := Object{"ok": true, "gift": s.gift(object(res.data))}
	if action == "upgrade" {
		wallet, ok := s.call(w, withRefreshedCookies(r, res.cookies), http.MethodGet, "/api/stars/wallet", nil)
		if !ok {
			return true
		}
		data["cost"] = number(object(res.data)["upgrade_price_stars"])
		data["starsBalance"] = number(object(wallet.data)["balance"])
	}
	s.wrap(w, http.StatusOK, data)
	return true
}

// listingPrice accepts the native starsAmount (and the older priceStars name) only
// as a positive whole number; the API keeps its own minimum and maximum.
func listingPrice(body Object) (int64, bool) {
	value, found := body["starsAmount"]
	if !found {
		value = body["priceStars"]
	}
	raw, ok := value.(json.Number)
	if !ok {
		return 0, false
	}
	amount, err := raw.Int64()
	return amount, err == nil && amount > 0
}

func (s *Server) giftUpgradePreview(w http.ResponseWriter, r *http.Request, id string) {
	res, ok := s.call(w, r, http.MethodGet, "/api/gifts/"+id, nil)
	if !ok {
		return
	}
	gift := object(res.data)
	if !boolean(gift["is_owned_by_me"]) {
		s.fail(w, http.StatusForbidden, "FORBIDDEN", "Улучшить подарок может владелец")
		return
	}
	if boolean(gift["upgraded"]) || !boolean(gift["can_upgrade"]) {
		s.fail(w, http.StatusConflict, "ALREADY_UPGRADED", "Этот подарок нельзя улучшить повторно")
		return
	}
	designSlug := text(s.gift(gift)["templateSlug"])
	catalog, ok := s.call(w, withRefreshedCookies(r, res.cookies), http.MethodGet, "/api/gifts/catalog/"+url.PathEscape(designSlug), nil)
	if !ok {
		return
	}
	design := object(catalog.data)
	base := s.publicOrigin + "/api/gifts/art/"
	models, patterns, backdrops := []any{}, []any{}, []any{}
	for _, value := range array(design["models"]) {
		name := text(object(value)["name"])
		art := base + "model/" + designSlug + "/" + artSlug(name)
		models = append(models, Object{"name": name, "modelPngUrl": s.giftPreviewPNG(art + "?ext=png&size=256"), "modelLottieUrl": art + "?ext=tgs"})
	}
	for _, value := range array(design["symbols"]) {
		name := text(object(value)["name"])
		patterns = append(patterns, Object{"name": name, "patternImageUrl": base + "symbol/" + designSlug + "/" + artSlug(name) + "?ext=png&size=64"})
	}
	for _, value := range array(design["backdrops"]) {
		row := object(value)
		backdrops = append(backdrops, Object{"name": row["name"], "centerColor": row["center"], "edgeColor": row["edge"]})
	}
	s.wrap(w, http.StatusOK, Object{"cost": number(design["upgrade_price_stars"]), "models": models, "patterns": patterns, "backdrops": backdrops})
}
