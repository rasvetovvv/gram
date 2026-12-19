package androidcompat

import (
	"net/url"
	"regexp"
	"strings"
)

// The website's profile link chips (profile-link-chips.tsx, lib/profile-links.ts): a link
// keeps its own title; without one a known service is shown by name and anything else by
// its host. The chips also include the separate Telegram and GitHub fields.
var linkServices = []struct {
	name  string
	hosts []string
}{
	{"Telegram", []string{"t.me", "telegram.me", "telegram.org"}},
	{"GitHub", []string{"github.com"}},
	{"YouTube", []string{"youtube.com", "youtu.be"}},
	{"Instagram", []string{"instagram.com"}},
	{"Discord", []string{"discord.gg", "discord.com"}},
	{"Twitch", []string{"twitch.tv"}},
	{"Spotify", []string{"open.spotify.com", "spotify.com"}},
	{"TikTok", []string{"tiktok.com"}},
	{"X", []string{"x.com", "twitter.com"}},
}

// accountLinkFields are GRAM's own fields the website shows first among the link chips.
var accountLinkFields = []string{"telegram_url", "github_url"}

func linkHost(address string) string {
	host := address
	if parsed, err := url.Parse(address); err == nil && parsed.Hostname() != "" {
		host = parsed.Hostname()
	}
	return strings.TrimPrefix(strings.ToLower(host), "www.")
}

// linkLabel is what the website writes on a chip for this link.
func linkLabel(address, title string) string {
	if title = strings.TrimSpace(title); title != "" {
		return title
	}
	host := linkHost(address)
	for _, service := range linkServices {
		for _, name := range service.hosts {
			if host == name || strings.HasSuffix(host, "."+name) {
				return service.name
			}
		}
	}
	return host
}

// profileLinks renders the chips in the website's order. Native Preview draws a link by its
// label and has no fallback of its own, so an untitled link used to appear empty.
func profileLinks(user Object) []any {
	links := []any{}
	for _, field := range accountLinkFields {
		if address := text(user[field]); address != "" {
			links = append(links, Object{"url": address, "label": linkLabel(address, "")})
		}
	}
	for _, entry := range array(user["profile_links"]) {
		link := object(entry)
		if address := text(link["url"]); address != "" {
			links = append(links, Object{"url": address, "label": linkLabel(address, text(link["title"]))})
		}
	}
	return links
}

// applyProfileLinks maps the native link list back. The form sends the rendered list again, so
// a label equal to the derived one stays untitled, and the Telegram/GitHub chips go back to
// their own fields (removing such a chip in the app clears the field) instead of being
// duplicated into profile_links.
func applyProfileLinks(payload, current Object, links []Object) {
	rest := []any{}
	kept := map[string]bool{}
	for _, link := range links {
		address, label := text(link["url"]), text(link["label"])
		own := ""
		for _, field := range accountLinkFields {
			if saved := text(current[field]); saved != "" && saved == address && !kept[field] {
				own = field
				break
			}
		}
		if own != "" && strings.TrimSpace(label) == linkLabel(address, "") {
			kept[own] = true
			continue
		}
		if strings.TrimSpace(label) == linkLabel(address, "") {
			label = ""
		}
		rest = append(rest, Object{"url": address, "title": label})
	}
	for _, field := range accountLinkFields {
		if text(current[field]) != "" && !kept[field] {
			payload[field] = nil
		}
	}
	payload["profile_links"] = rest
}

// sharedLink maps the share links older app builds sent (<origin>/android-api/u/<name>, /post/<id>,
// /dashboard/messages/join/<code>, /ch/<handle>, /legal) to the website's pages, so links already
// sent in chats and printed QR codes open. Newer builds share the website's addresses directly
// (patch-site-links.ps1). The website has no public page for a channel handle: chats instead.
var sharedLinkPattern = regexp.MustCompile(`^/(u|post|ch|dashboard/messages/join)/([^/]+)/?$`)

func (s *Server) sharedLink(path string) string {
	if path == "/legal" {
		return s.publicOrigin + "/terms"
	}
	match := sharedLinkPattern.FindStringSubmatch(path)
	if match == nil {
		return ""
	}
	value := url.PathEscape(match[2])
	switch match[1] {
	case "u":
		return s.publicOrigin + "/u/" + value
	case "post":
		return s.publicOrigin + "/post/" + value
	case "dashboard/messages/join":
		return s.publicOrigin + "/join/" + value
	}
	return s.publicOrigin + "/chats"
}
