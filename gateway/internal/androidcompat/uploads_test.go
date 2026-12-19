package androidcompat

import (
	"bytes"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestNativeUploadStreamsMultipartAndScopesReturnedURL(t *testing.T) {
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	part, _ := writer.CreateFormFile("file", "phone.png")
	_, _ = part.Write([]byte("fixture-file-bytes"))
	_ = writer.WriteField("kind", "image") // Native may put metadata after the file.
	_ = writer.Close()
	uploads := 0
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/auth/me" {
			_ = json.NewEncoder(w).Encode(Object{"id": testChatID})
			return
		}
		if r.URL.Path != "/api/uploads/media" || r.Method != http.MethodPost || r.Header.Get("Origin") != "https://imlarp.xyz" {
			t.Fatal("incorrect upload destination")
		}
		if err := r.ParseMultipartForm(1 << 20); err != nil {
			t.Fatal(err)
		}
		file, _, err := r.FormFile("file")
		if err != nil {
			t.Fatal(err)
		}
		defer file.Close()
		payload, _ := io.ReadAll(file)
		if string(payload) != "fixture-file-bytes" || r.FormValue("kind") != "image" {
			t.Fatal("multipart was changed")
		}
		uploads++
		_ = json.NewEncoder(w).Encode(Object{"url": "/media/posts/fixture.png"})
	})
	r := httptest.NewRequest(http.MethodPost, "/api/account/upload", bytes.NewReader(body.Bytes()))
	r.Header.Set("Content-Type", writer.FormDataContentType())
	r.AddCookie(&http.Cookie{Name: "gram_access", Value: "fixture"})
	r.AddCookie(&http.Cookie{Name: "csrf_token", Value: "csrf"})
	r.Header.Set("x-csrf-token", "csrf")
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	var result Object
	_ = json.Unmarshal(w.Body.Bytes(), &result)
	if w.Code != 200 || uploads != 1 || object(result["data"])["url"] != "https://imlarp.xyz/android-api/media/posts/fixture.png" {
		t.Fatalf("upload failed: %s", w.Body.String())
	}
}

func TestNativeUploadRejectsUnauthenticatedOrInvalidRequests(t *testing.T) {
	calls := 0
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.URL.Path == "/api/uploads/media" {
			t.Fatal("unauthenticated file reached upstream")
		}
		w.WriteHeader(401)
		_ = json.NewEncoder(w).Encode(Object{"detail": "sign in"})
	})
	if request(s, "POST", "/api/account/upload", "", false).Code != 403 || calls != 0 {
		t.Fatal("upload bypassed CSRF")
	}
	if request(s, "POST", "/api/account/upload", "{}", true).Code != 415 || calls != 0 {
		t.Fatal("invalid multipart accepted")
	}
	r := httptest.NewRequest("POST", "/api/account/upload", bytes.NewBufferString("file"))
	r.Header.Set("Content-Type", "multipart/form-data; boundary=fixture")
	r.AddCookie(&http.Cookie{Name: "csrf_token", Value: "csrf"})
	r.Header.Set("x-csrf-token", "csrf")
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	if w.Code != 401 {
		t.Fatalf("unexpected auth result %d", w.Code)
	}
}
