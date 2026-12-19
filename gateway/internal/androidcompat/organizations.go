package androidcompat

import (
	"net/http"
	"net/url"
	"strings"
)

// Native organization screens (d.u1/c0/s1/q4/t1/Y0/p2/V1/w0/g1) over api/app/native_orgs.py.

func nativeOrganizationBadge(v Object) any {
	if len(v) == 0 {
		return nil
	}
	// OrganizationBadgePayload strings are non-null with defaults: absent, never null.
	badge := Object{}
	for from, to := range map[string]string{"id": "id", "name": "name", "glyph_type": "glyphType", "glyph": "glyph",
		"glyph_svg": "glyphSvg", "glyph_color": "glyphColor", "color_from": "colorFrom", "color_to": "colorTo"} {
		if value, isText := v[from].(string); isText {
			badge[to] = value
		}
	}
	return badge
}

func nativeOrganizationMember(s *Server, v Object) Object {
	return Object{"id": v["id"], "username": v["username"], "displayName": v["display_name"], "avatarUrl": s.absolute(v["avatar_url"]),
		"isOwner": boolean(v["is_owner"]), "isCreator": boolean(v["is_creator"]), "isViewer": boolean(v["is_viewer"])}
}

func organizationDraft(body Object) Object {
	draft := Object{}
	for from, to := range map[string]string{"name": "name", "glyphType": "glyph_type", "glyph": "glyph", "glyphSvg": "glyph_svg",
		"glyphColor": "glyph_color", "colorFrom": "color_from", "colorTo": "color_to"} {
		if value, found := body[from]; found && value != nil {
			draft[to] = value
		}
	}
	return draft
}

func (s *Server) organizationRoute(w http.ResponseWriter, r *http.Request, path string, body Object) bool {
	const base = "/api/organizations"
	if path != base && !strings.HasPrefix(path, base+"/") {
		return false
	}
	switch {
	case path == base && r.Method == http.MethodGet:
		res, ok := s.call(w, r, http.MethodGet, base, nil)
		if ok {
			v := object(res.data)
			summaries := []any{}
			for _, entry := range array(v["organizations"]) {
				row := object(entry)
				summary := object(nativeOrganizationBadge(row))
				summary["membersCount"], summary["ownersCount"], summary["isCreator"] = number(row["members_count"]), number(row["owners_count"]), boolean(row["is_creator"])
				summaries = append(summaries, summary)
			}
			s.wrap(w, http.StatusOK, Object{"priceStars": number(v["price_stars"]), "ownerPriceStars": number(v["owner_price_stars"]),
				"ownerLimit": number(v["owner_limit"]), "memberLimit": number(v["member_limit"]), "organizations": summaries,
				"membership": nativeOrganizationBadge(object(v["membership"]))})
		}
		return true
	case path == base && r.Method == http.MethodPost:
		res, ok := s.call(w, r, http.MethodPost, base, organizationDraft(body))
		if ok {
			s.wrap(w, http.StatusOK, Object{"organization": nativeOrganizationBadge(object(res.data))})
		}
		return true
	case path == base+"/membership" && r.Method == http.MethodDelete:
		if _, ok := s.call(w, r, http.MethodDelete, base+"/membership", nil); ok {
			s.wrap(w, http.StatusOK, Object{"ok": true})
		}
		return true
	}
	parts := strings.Split(strings.TrimPrefix(path, base+"/"), "/")
	id := parts[0]
	if !identifier.MatchString(id) {
		s.fail(w, http.StatusBadRequest, "INVALID_REQUEST", "Некорректная организация")
		return true
	}
	target := base + "/" + id
	switch {
	case len(parts) == 1 && r.Method == http.MethodPatch:
		res, ok := s.call(w, r, http.MethodPatch, target, organizationDraft(body))
		if ok {
			s.wrap(w, http.StatusOK, Object{"organization": nativeOrganizationBadge(object(res.data))})
		}
	case len(parts) == 1 && r.Method == http.MethodDelete:
		if _, ok := s.call(w, r, http.MethodDelete, target, nil); ok {
			s.wrap(w, http.StatusOK, Object{"ok": true})
		}
	case len(parts) == 2 && parts[1] == "card" && r.Method == http.MethodGet:
		res, ok := s.call(w, r, http.MethodGet, target+"/card", nil)
		if ok {
			v := object(res.data)
			var owner any
			if row := object(v["owner"]); len(row) > 0 {
				owner = Object{"username": row["username"], "displayName": row["display_name"], "avatarUrl": s.absolute(row["avatar_url"])}
			}
			s.wrap(w, http.StatusOK, Object{"organization": nativeOrganizationBadge(object(v["organization"])), "owner": owner,
				"membersCount": number(v["members_count"])})
		}
	case len(parts) == 2 && parts[1] == "members" && r.Method == http.MethodGet:
		res, ok := s.call(w, r, http.MethodGet, target+"/members", nil)
		if ok {
			members := []any{}
			for _, row := range array(res.data) {
				members = append(members, nativeOrganizationMember(s, object(row)))
			}
			s.wrap(w, http.StatusOK, Object{"members": members})
		}
	case len(parts) == 2 && parts[1] == "members" && r.Method == http.MethodPost:
		name := strings.TrimPrefix(strings.TrimSpace(text(body["username"])), "@")
		if name == "" {
			s.fail(w, http.StatusBadRequest, "INVALID_REQUEST", "Укажите пользователя")
			return true
		}
		res, ok := s.call(w, r, http.MethodPost, target+"/members", Object{"username": name})
		if ok {
			s.wrap(w, http.StatusOK, Object{"ok": true, "member": nativeOrganizationMember(s, object(res.data))})
		}
	case len(parts) == 3 && (parts[1] == "members" || parts[1] == "owners") && r.Method == http.MethodDelete && identifier.MatchString(parts[2]):
		if _, ok := s.call(w, r, http.MethodDelete, target+"/"+parts[1]+"/"+parts[2], nil); ok {
			s.wrap(w, http.StatusOK, Object{"ok": true})
		}
	case len(parts) == 2 && parts[1] == "owners" && r.Method == http.MethodPost:
		user := text(body["userId"])
		if !identifier.MatchString(user) {
			s.fail(w, http.StatusBadRequest, "INVALID_REQUEST", "Некорректный пользователь")
			return true
		}
		res, ok := s.call(w, r, http.MethodPost, target+"/owners", Object{"user_id": user})
		if ok {
			s.wrap(w, http.StatusOK, Object{"ok": true, "member": nativeOrganizationMember(s, object(res.data))})
		}
	default:
		s.fail(w, http.StatusNotImplemented, "NOT_IMPLEMENTED", "Это действие с организацией не поддерживается")
	}
	return true
}

// userOrganization reads the badge shown on a profile; a failure leaves the profile without it.
func (s *Server) userOrganization(r *http.Request, cookies []*http.Cookie, username string) any {
	res, err := s.upstreamRequest(r.Context(), http.MethodGet, "/api/users/"+url.PathEscape(username)+"/organization", nil, cookies)
	if err != nil || res.status != http.StatusOK {
		return nil
	}
	return nativeOrganizationBadge(object(res.data))
}
