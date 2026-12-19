package androidcompat

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
)

func TestVoiceWaveformPreservesNativePacking(t *testing.T) {
	// Captured from fj.e4.j in the actual Preview APK with PayloadProbe --waveform.
	golden := []any{int64(0), int64(7), int64(15), int64(23), int64(31), int64(31), int64(0), int64(15)}
	if nativeWaveform(golden) != "IL/3P3g=" {
		t.Fatal("waveform differs from native encoder")
	}
	for count := 1; count <= 100; count++ {
		peaks, wanted := []any{}, []string{}
		for i := 0; i < count; i++ {
			value := int64(i % 32)
			peaks = append(peaks, value)
			wanted = append(wanted, strconv.FormatInt(value, 10))
		}
		// The native wire format stores bytes without a sample count; padding
		// can be decoded as one final zero. Normal 64/100-bar recordings are exact.
		for len(wanted) < ((count*5+7)/8)*8/5 {
			wanted = append(wanted, "0")
		}
		decoded, err := websiteWaveform(nativeWaveform(peaks))
		if err != nil || decoded != strings.Join(wanted, ",") {
			t.Fatalf("waveform length %d: %s %v", count, decoded, err)
		}
	}
	for _, raw := range []string{"!", strings.Repeat("A", 89), strings.Repeat("A", 88)} {
		if _, err := websiteWaveform(raw); err == nil {
			t.Fatalf("invalid waveform accepted: %d bytes", len(raw))
		}
	}
}

func TestDocumentAndVoiceSendUseExistingWebsiteHandlers(t *testing.T) {
	for _, kind := range []string{"file", "voice"} {
		t.Run(kind, func(t *testing.T) {
			asset, contentType, endpoint := "/api/feed/files/"+testChatID+"-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.txt", "application/octet-stream", "/messages/media"
			media := Object{"type": kind, "url": asset, "name": "C:\\Downloads\\Отчёт.txt", "sizeBytes": 999999}
			if kind == "voice" {
				asset, contentType, endpoint = "/media/posts/"+testChatID+"-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.mp4", "video/mp4", "/voice"
				media["url"], media["durationMs"], media["waveform"] = asset, 2400, nativeWaveform([]any{int64(0), int64(31), int64(15)})
			}
			writes := 0
			s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
				switch r.URL.Path {
				case "/api/chats/" + testChatID + "/info":
					_ = json.NewEncoder(w).Encode(Object{"chat": Object{"id": testChatID}})
				case "/api/auth/me":
					_ = json.NewEncoder(w).Encode(Object{"id": testChatID})
				case asset:
					w.Header().Set("Content-Type", contentType)
					_, _ = w.Write([]byte("fixture-bytes"))
				case "/api/chats/" + testChatID + endpoint:
					if err := r.ParseMultipartForm(1 << 20); err != nil {
						t.Fatal(err)
					}
					file, header, err := r.FormFile("file")
					if err != nil {
						t.Fatal(err)
					}
					defer file.Close()
					bytes, _ := io.ReadAll(file)
					if string(bytes) != "fixture-bytes" || r.FormValue("client_message_id") != testMessageID || r.FormValue("reply_to_id") != testChatID {
						t.Error("attachment metadata lost")
					}
					if kind == "file" && header.Filename != "Отчёт.txt" {
						t.Error("original document name lost")
					}
					if kind == "voice" && (r.FormValue("duration_ms") != "2400" || r.FormValue("peaks") != "0,31,15") {
						t.Error("voice metadata lost")
					}
					writes++
					_ = json.NewEncoder(w).Encode(Object{"id": testMessageID, "sender": Object{"id": testChatID}})
				default:
					t.Error("unexpected upstream route: " + r.URL.Path)
					w.WriteHeader(404)
				}
			})
			body, _ := json.Marshal(Object{"clientMessageId": testMessageID, "replyToId": testChatID, "media": media})
			response := request(s, "POST", "/api/social/messages/"+testChatID, string(body), true)
			if response.Code != 200 || writes != 1 {
				t.Fatalf("attachment failed: %s", response.Body.String())
			}
		})
	}
}

func TestVoiceRejectsInvalidMetadataBeforeUploading(t *testing.T) {
	for _, duration := range []string{"299", "600001", "2400.5", `"2400"`} {
		s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path != "/api/chats/"+testChatID+"/info" {
				t.Error("invalid voice reached upload handler")
			}
			_ = json.NewEncoder(w).Encode(Object{"chat": Object{"id": testChatID}})
		})
		body := fmt.Sprintf(`{"clientMessageId":%q,"media":{"type":"voice","durationMs":%s,"waveform":""}}`, testMessageID, duration)
		if response := request(s, "POST", "/api/social/messages/"+testChatID, body, true); response.Code != 422 {
			t.Fatalf("invalid voice status=%d", response.Code)
		}
	}
}

func TestProtectedDocumentProxyPreservesDownloadAndAuthorization(t *testing.T) {
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/chats/files/fixture.txt" || r.Header.Get("Range") != "bytes=0-5" {
			t.Error("wrong document proxy request")
		}
		if cookie, err := r.Cookie("gram_access"); err != nil || cookie.Value != "access" {
			t.Error("missing document session")
		}
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("Content-Disposition", `attachment; filename="fixture.txt"`)
		w.WriteHeader(206)
		_, _ = w.Write([]byte("sample"))
	})
	r, _ := http.NewRequest("GET", s.publicOrigin+s.cookiePath+"/api/chats/files/fixture.txt", nil)
	r.AddCookie(&http.Cookie{Name: "gram_access", Value: "access"})
	r.Header.Set("Range", "bytes=0-5")
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	if w.Code != 206 || w.Header().Get("Content-Disposition") == "" {
		t.Fatal("download response lost")
	}
	for _, path := range []string{"/api/chats/files/../secret", "/api/chats/files/x?token=1", "/api/auth/me/x", "/api/feed/files/"} {
		if protectedDocumentPath(path) {
			t.Error("invalid document route accepted")
		}
	}
}
