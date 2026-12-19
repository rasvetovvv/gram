package androidcompat

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
)

const testDraftFile = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png"

func TestChatPhotoSendStreamsOwnDraftWithRetryIDAndReply(t *testing.T) {
	posts := 0
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/chats/" + testChatID + "/info":
			_ = json.NewEncoder(w).Encode(Object{"chat": Object{"id": testChatID}})
		case "/api/auth/me":
			_ = json.NewEncoder(w).Encode(Object{"id": testChatID})
		case "/media/posts/" + testChatID + "-" + testDraftFile:
			if cookie, err := r.Cookie("gram_access"); err != nil || cookie.Value != "access" {
				t.Error("draft lost authentication")
			}
			w.Header().Set("Content-Type", "image/png")
			_, _ = w.Write([]byte("fixture-image"))
		case "/api/chats/" + testChatID + "/messages/media":
			if r.Method != "POST" || r.Header.Get("Origin") != "https://imlarp.xyz" {
				t.Error("wrong media destination")
			}
			if err := r.ParseMultipartForm(1 << 20); err != nil {
				t.Error(err)
				return
			}
			file, header, err := r.FormFile("file")
			if err != nil {
				t.Error(err)
				return
			}
			defer file.Close()
			bytes, _ := io.ReadAll(file)
			if string(bytes) != "fixture-image" || header.Header.Get("Content-Type") != "image/png" {
				t.Error("attachment bytes/type changed")
			}
			if r.FormValue("client_message_id") != testMessageID || r.FormValue("reply_to_id") != testChatID || r.FormValue("caption") != "Фото 🎁" {
				t.Error("retry id, reply or caption lost")
			}
			posts++
			w.WriteHeader(201)
			_ = json.NewEncoder(w).Encode(Object{"id": testMessageID, "media_url": "/media/chats/fixture.png", "media_kind": "image", "sender": Object{"id": testChatID}})
		default:
			t.Errorf("unexpected upstream route %s", r.URL.Path)
			w.WriteHeader(404)
		}
	})
	body := `{"content":"Фото 🎁","clientMessageId":"` + testMessageID + `","replyToId":"` + testChatID + `","media":{"type":"image","url":"https://imlarp.xyz/android-api/media/posts/` + testChatID + `-` + testDraftFile + `"}}`
	w := request(s, "POST", "/api/social/messages/"+testChatID, body, true)
	if w.Code != 200 || posts != 1 || !strings.Contains(w.Body.String(), "/android-api/media/chats/fixture.png") {
		t.Fatalf("attachment failed: %s", w.Body.String())
	}
}

func TestChatMediaCannotFetchExternalOtherUsersOrNonDraftAssets(t *testing.T) {
	for _, asset := range []string{"https://evil.invalid/image.png", "http://127.0.0.1:8000/secrets", "/media/posts/" + testMessageID + "-" + testDraftFile, "/media/posts/" + testChatID + "-" + testDraftFile + "?redirect=1", "/media/chats/" + testChatID + "-" + testDraftFile} {
		mutations := 0
		s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
			switch r.URL.Path {
			case "/api/chats/" + testChatID + "/info":
				_ = json.NewEncoder(w).Encode(Object{"chat": Object{"id": testChatID}})
			case "/api/auth/me":
				_ = json.NewEncoder(w).Encode(Object{"id": testChatID})
			default:
				mutations++
				t.Errorf("untrusted asset reached upstream: %s", r.URL.Path)
			}
		})
		body, _ := json.Marshal(Object{"clientMessageId": testMessageID, "media": Object{"type": "image", "url": asset}})
		w := request(s, "POST", "/api/social/messages/"+testChatID, string(body), true)
		if w.Code < 400 || mutations != 0 {
			t.Fatal("untrusted attachment accepted")
		}
	}
}
