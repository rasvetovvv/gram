package androidcompat

import (
	"encoding/json"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"path"
	"regexp"
	"strconv"
	"strings"
	"time"
)

var nativeDraftName = regexp.MustCompile(`^[a-f0-9]{32}\.(png|jpg|webp|mp4|webm)$`)
var nativeDocumentDraftName = regexp.MustCompile(`^[a-f0-9]{32}\.(pdf|zip|txt|md|csv|json|log)$`)

func (s *Server) sendChatMedia(w http.ResponseWriter, r *http.Request, chatID string, body Object) {
	media := object(body["media"])
	kind := text(media["type"])
	if kind != "image" && kind != "photo" && kind != "video" && kind != "file" && kind != "voice" {
		s.fail(w, 501, "NOT_IMPLEMENTED", "Этот вид вложения ещё не подключён")
		return
	}
	if boolean(body["silent"]) || text(body["effectId"]) != "" {
		s.fail(w, 501, "NOT_IMPLEMENTED", "Этот режим отправки вложений ещё не подключён")
		return
	}
	clientID := text(body["clientMessageId"])
	if !identifier.MatchString(clientID) || (text(body["replyToId"]) != "" && !identifier.MatchString(text(body["replyToId"]))) {
		s.fail(w, 400, "INVALID_REQUEST", "Некорректный идентификатор сообщения")
		return
	}
	if len([]rune(text(body["content"]))) > 2000 {
		s.fail(w, 422, "INVALID_REQUEST", "Подпись превышает 2000 символов")
		return
	}
	fields := map[string]string{"caption": text(body["content"]), "client_message_id": clientID, "reply_to_id": text(body["replyToId"])}
	endpoint := "/messages/media"
	if kind == "voice" {
		duration := integer(media["durationMs"])
		peaks, err := websiteWaveform(text(media["waveform"]))
		if duration < 300 || duration > 600000 || err != nil || text(body["content"]) != "" {
			s.fail(w, 422, "INVALID_VOICE", "Проверьте длительность и звуковую волну записи")
			return
		}
		fields["duration_ms"], fields["peaks"] = strconv.FormatInt(duration, 10), peaks
		endpoint = "/voice"
	}
	asset := s.gramMedia(media["url"])
	validDraft := strings.HasPrefix(asset, "/media/posts/") && protectedMediaPath(asset)
	if kind == "file" {
		validDraft = strings.HasPrefix(asset, "/api/feed/files/") && protectedDocumentPath(asset)
	}
	if !validDraft {
		s.fail(w, 400, "INVALID_FILE", "Используйте файл, загруженный в GRAM")
		return
	}
	me, ok := s.call(w, r, http.MethodGet, "/api/auth/me", nil)
	if !ok {
		return
	}
	r = withRefreshedCookies(r, me.cookies)
	owner := text(object(me.data)["id"])
	filename := path.Base(asset)
	suffix := strings.TrimPrefix(filename, owner+"-")
	validName := nativeDraftName.MatchString(suffix)
	if kind == "file" {
		validName = nativeDocumentDraftName.MatchString(suffix)
	}
	if !identifier.MatchString(owner) || suffix == filename || !validName {
		s.fail(w, 403, "INVALID_FILE", "Можно отправить только собственную загрузку")
		return
	}
	extension := path.Ext(filename)
	if kind != "file" && ((kind == "video" || kind == "voice") != (extension == ".mp4" || extension == ".webm")) {
		s.fail(w, 422, "INVALID_FILE", "Тип вложения не совпадает с файлом")
		return
	}
	target := *s.upstream
	target.Path = strings.TrimRight(target.Path, "/") + asset
	target.RawQuery = ""
	download, err := http.NewRequestWithContext(r.Context(), http.MethodGet, target.String(), nil)
	if err != nil {
		s.fail(w, 502, "UPLOAD_FAILED", "Не удалось прочитать загрузку")
		return
	}
	download.Header.Set("Origin", s.publicOrigin)
	for _, cookie := range upstreamCookies(r) {
		download.AddCookie(cookie)
	}
	client := *s.client
	client.Timeout = 3 * time.Minute
	source, err := client.Do(download)
	if err != nil {
		s.fail(w, 502, "UPLOAD_FAILED", "Не удалось прочитать загрузку")
		return
	}
	defer source.Body.Close()
	if source.StatusCode != 200 {
		status := source.StatusCode
		if status < 400 {
			status = http.StatusBadGateway
		}
		s.fail(w, status, "INVALID_FILE", "Загрузка недоступна")
		return
	}
	if source.ContentLength > maxNativeUploadBytes {
		s.fail(w, 413, "FILE_TOO_LARGE", "Файл превышает лимит загрузки")
		return
	}
	contentType, _, err := mime.ParseMediaType(source.Header.Get("Content-Type"))
	validType := (kind == "video" || kind == "voice") && strings.HasPrefix(contentType, "video/") ||
		(kind == "image" || kind == "photo") && strings.HasPrefix(contentType, "image/") ||
		kind == "file" && contentType == "application/octet-stream"
	if err != nil || !validType {
		s.fail(w, 422, "INVALID_FILE", "Некорректный тип файла")
		return
	}
	if kind == "file" {
		name := strings.ReplaceAll(text(media["name"]), "\\", "/")
		name = path.Base(name)
		if name == "." || name == "/" || name == "" || len([]rune(name)) > 160 || strings.ContainsAny(name, "\r\n\x00") {
			s.fail(w, 422, "INVALID_FILE", "Некорректное имя файла")
			return
		}
		filename = name
	}
	reader, writer := io.Pipe()
	defer reader.Close()
	form := multipart.NewWriter(writer)
	go func() {
		writeFile := func() error {
			for key, value := range fields {
				if value != "" {
					if err := form.WriteField(key, value); err != nil {
						return err
					}
				}
			}
			headers := textproto.MIMEHeader{}
			// Multipart form uploads need filename="UTF-8 bytes". FormatMediaType
			// emits filename*= for non-ASCII, which Starlette treats as a text part.
			escapedName := strings.NewReplacer("\\", "\\\\", `"`, `\"`).Replace(filename)
			headers.Set("Content-Disposition", `form-data; name="file"; filename="`+escapedName+`"`)
			headers.Set("Content-Type", contentType)
			part, err := form.CreatePart(headers)
			if err != nil {
				return err
			}
			if _, err = io.Copy(part, io.LimitReader(source.Body, maxNativeUploadBytes)); err != nil {
				return err
			}
			return form.Close()
		}
		_ = writer.CloseWithError(writeFile())
	}()
	target = *s.upstream
	target.Path = strings.TrimRight(target.Path, "/") + "/api/chats/" + chatID + endpoint
	target.RawQuery = ""
	request, err := http.NewRequestWithContext(r.Context(), http.MethodPost, target.String(), reader)
	if err != nil {
		s.fail(w, 502, "UPLOAD_FAILED", "Не удалось отправить вложение")
		return
	}
	request.Header.Set("Content-Type", form.FormDataContentType())
	request.Header.Set("Origin", s.publicOrigin)
	request.Header.Set("User-Agent", "GRAM-Android-Compatibility/0.1")
	for _, cookie := range upstreamCookies(r) {
		request.AddCookie(cookie)
	}
	response, err := client.Do(request)
	if err != nil {
		s.fail(w, 502, "UPLOAD_FAILED", "Не удалось отправить вложение")
		return
	}
	defer response.Body.Close()
	var data Object
	decoder := json.NewDecoder(io.LimitReader(response.Body, 1<<20))
	decoder.UseNumber()
	if decoder.Decode(&data) != nil {
		s.fail(w, 502, "UPLOAD_FAILED", "Сервер вернул некорректный ответ")
		return
	}
	s.transferCookies(w, response.Cookies())
	if response.StatusCode >= 400 {
		s.fail(w, response.StatusCode, "UPLOAD_REJECTED", firstText(data["detail"], "Сервер отклонил вложение"))
		return
	}
	s.wrap(w, 200, Object{"ok": true, "messageId": data["id"], "message": s.message(data)})
}
