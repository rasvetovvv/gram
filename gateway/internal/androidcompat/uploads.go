package androidcompat

import (
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"strings"
	"time"
)

// Match GRAM's largest current Premium clip, plus multipart headers. The API
// validates the caller's actual ceiling and the file's contents. Stream the
// request unchanged so large files do not accumulate in the adapter's heap.
const maxNativeUploadBytes = 257 << 20

func (s *Server) uploadMedia(w http.ResponseWriter, r *http.Request) {
	data, ok := s.forwardMultipart(w, r, "/api/uploads/media")
	if !ok {
		return
	}
	if text(data["url"]) == "" {
		s.fail(w, 502, "UPLOAD_FAILED", "В ответе сервера отсутствует файл")
		return
	}
	s.wrap(w, http.StatusOK, Object{"url": s.previewMedia(data["url"]), "thumb": nil, "posterUrl": nil})
}

// forwardMultipart streams a native multipart request unchanged to a GRAM endpoint that takes
// the same form fields, and returns GRAM's JSON answer (failures are already written).
func (s *Server) forwardMultipart(w http.ResponseWriter, r *http.Request, path string) (Object, bool) {
	mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mediaType != "multipart/form-data" {
		s.fail(w, http.StatusUnsupportedMediaType, "INVALID_FILE", "Отправьте файл как multipart/form-data")
		return nil, false
	}
	if r.ContentLength > maxNativeUploadBytes {
		s.fail(w, http.StatusRequestEntityTooLarge, "FILE_TOO_LARGE", "Файл превышает лимит загрузки")
		return nil, false
	}
	me, ok := s.call(w, r, http.MethodGet, "/api/auth/me", nil)
	if !ok {
		return nil, false
	}
	r = withRefreshedCookies(r, me.cookies)
	target := *s.upstream
	target.Path = strings.TrimRight(target.Path, "/") + path
	target.RawQuery = ""
	request, err := http.NewRequestWithContext(r.Context(), http.MethodPost, target.String(), http.MaxBytesReader(w, r.Body, maxNativeUploadBytes))
	if err != nil {
		s.fail(w, 502, "UPLOAD_FAILED", "Не удалось загрузить файл")
		return nil, false
	}
	request.ContentLength = r.ContentLength
	request.Header.Set("Content-Type", r.Header.Get("Content-Type"))
	request.Header.Set("Origin", s.publicOrigin)
	request.Header.Set("User-Agent", "GRAM-Android-Compatibility/0.1")
	for _, cookie := range upstreamCookies(r) {
		request.AddCookie(cookie)
	}
	client := *s.client
	client.Timeout = 3 * time.Minute
	response, err := client.Do(request)
	if err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			s.fail(w, 413, "FILE_TOO_LARGE", "Файл превышает лимит загрузки")
		} else {
			s.fail(w, 502, "UPLOAD_FAILED", "Не удалось загрузить файл")
		}
		return nil, false
	}
	defer response.Body.Close()
	var data Object
	decoder := json.NewDecoder(io.LimitReader(response.Body, 1<<20))
	decoder.UseNumber()
	if decoder.Decode(&data) != nil {
		s.fail(w, 502, "UPLOAD_FAILED", "Сервер вернул некорректный ответ")
		return nil, false
	}
	s.transferCookies(w, response.Cookies())
	if response.StatusCode >= 400 {
		s.fail(w, response.StatusCode, "UPLOAD_REJECTED", firstText(data["detail"], "Сервер отклонил файл"))
		return nil, false
	}
	return data, true
}
