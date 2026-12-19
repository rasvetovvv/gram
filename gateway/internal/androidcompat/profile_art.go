package androidcompat

import (
	"io"
	"log"
	"net/http"
	"net/url"
	"regexp"
	"strings"
)

var artworkPath = regexp.MustCompile(`^/api/gifts/art/(original/[a-z0-9][a-z0-9-]*|(model|symbol)/[a-z0-9][a-z0-9-]*/[a-z0-9][a-z0-9-]*)$`)
var artworkFile = regexp.MustCompile(`^/gift-art/(.+)/(64|128|256|512)\.png$`)

func (s *Server) giftPreviewPNG(value any) any {
	source, err := url.Parse(text(value))
	if err != nil || source.Scheme+"://"+source.Host != s.publicOrigin || !artworkPath.MatchString(source.Path) {
		return value
	}
	return s.publicOrigin + s.cookiePath + "/gift-art/" +
		strings.TrimPrefix(source.Path, "/api/gifts/art/") + "/256.png"
}

func giftPNGSize(size string) string {
	switch size {
	case "64", "128", "256", "512":
		return size
	default:
		return "128"
	}
}

func (s *Server) staticGiftImage(w http.ResponseWriter, r *http.Request, path string) {
	target, size := giftFileTarget(path)
	s.serveGiftPNG(w, r, target, size)
}

func giftFileTarget(path string) (string, string) {
	if match := artworkFile.FindStringSubmatch(path); match != nil {
		return "/api/gifts/art/" + match[1], match[2]
	}
	return "", ""
}

// Preview rewrites certain image requests to /_next/image on its own API base.
// Only serve static, public GRAM gift artwork through that route.
func (s *Server) optimizedGiftImage(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.NotFound(w, r)
		return
	}
	source, err := url.Parse(r.URL.Query().Get("url"))
	if err != nil || source.User != nil || source.Fragment != "" {
		http.NotFound(w, r)
		return
	}
	if (source.IsAbs() || source.Host != "") && source.Scheme+"://"+source.Host != s.publicOrigin {
		http.NotFound(w, r)
		return
	}
	path := source.Path
	if strings.HasPrefix(path, s.cookiePath+"/") {
		path = strings.TrimPrefix(path, s.cookiePath)
	}
	query := source.Query()
	if query.Get("ext") != "" && query.Get("ext") != "png" {
		http.NotFound(w, r)
		return
	}
	size := query.Get("size")
	if strings.HasPrefix(path, "/gift-art/") {
		path, size = giftFileTarget(path)
	}
	s.serveGiftPNG(w, r, path, size)
}

func (s *Server) serveGiftPNG(w http.ResponseWriter, r *http.Request, path, size string) {
	if (r.Method != http.MethodGet && r.Method != http.MethodHead) || !artworkPath.MatchString(path) {
		http.NotFound(w, r)
		return
	}
	target := *s.upstream
	target.Path = strings.TrimRight(target.Path, "/") + path
	target.RawPath = ""
	target.RawQuery = url.Values{"ext": {"png"}, "size": {giftPNGSize(size)}}.Encode()
	request, err := http.NewRequestWithContext(r.Context(), http.MethodGet, target.String(), nil)
	if err != nil {
		http.Error(w, "Artwork unavailable", http.StatusBadGateway)
		return
	}
	response, err := s.client.Do(request)
	if err != nil {
		log.Printf("android_gift_image path=%q error=%v", path, err)
		http.Error(w, "Artwork unavailable", http.StatusBadGateway)
		return
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK || response.Header.Get("Content-Type") != "image/png" {
		log.Printf("android_gift_image path=%q status=%d type=%q", path, response.StatusCode, response.Header.Get("Content-Type"))
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "image/png")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", response.Header.Get("Cache-Control"))
	if length := response.Header.Get("Content-Length"); length != "" {
		w.Header().Set("Content-Length", length)
	}
	w.WriteHeader(http.StatusOK)
	if r.Method == http.MethodGet {
		_, _ = io.Copy(w, response.Body)
	}
}
