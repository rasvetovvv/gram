package androidcompat

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
	"github.com/vmihailenco/msgpack/v5"
)

const testChatID = "11111111-1111-4111-8111-111111111111"
const testMessageID = "22222222-2222-4222-8222-222222222222"

func testAdapter(t *testing.T, handler http.HandlerFunc) *Server {
	t.Helper()
	// Viewing someone's profile also asks whether the viewer muted their notifications; tests
	// that do not care about that answer get "not muted" instead of an unexpected path.
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet && strings.HasSuffix(r.URL.Path, "/notification-mute") {
			_, _ = w.Write([]byte(`{"muted":false}`))
			return
		}
		if r.Method == http.MethodGet && strings.HasPrefix(r.URL.Path, "/api/users/") && strings.HasSuffix(r.URL.Path, "/organization") {
			_, _ = w.Write([]byte(`null`))
			return
		}
		handler(w, r)
	}))
	t.Cleanup(upstream.Close)
	s, err := New(Config{Upstream: upstream.URL, PublicOrigin: "https://imlarp.xyz"})
	if err != nil {
		t.Fatal(err)
	}
	return s
}
func request(s *Server, method, path, body string, csrf bool) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	r.AddCookie(&http.Cookie{Name: "gram_access", Value: "access"})
	r.AddCookie(&http.Cookie{Name: "auth_refresh_token", Value: "refresh"})
	if csrf {
		r.AddCookie(&http.Cookie{Name: "csrf_token", Value: "csrf"})
		r.Header.Set("x-csrf-token", "csrf")
	}
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	return w
}
func TestLoginTranslatesCredentialsAndScopesCookies(t *testing.T) {
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/auth/login" {
			t.Errorf("unexpected path %s", r.URL.Path)
		}
		var body Object
		_ = json.NewDecoder(r.Body).Decode(&body)
		if body["identifier"] != "test@example.invalid" || body["two_factor_code"] != "" {
			t.Errorf("incorrect credential translation: %v", body)
		}
		http.SetCookie(w, &http.Cookie{Name: "gram_refresh", Value: "new-refresh", Path: "/", HttpOnly: true})
		_ = json.NewEncoder(w).Encode(Object{"user": Object{"id": testChatID, "username": "tester", "display_name": "Tester", "onboarding_complete": true, "joined_at": "2026-01-01T00:00:00Z"}})
	})
	w := request(s, "POST", "/api/auth/login", `{"email":"test@example.invalid","password":"fixture-password","twoFactorCode":null}`, true)
	if w.Code != 200 {
		t.Fatalf("login status %d: %s", w.Code, w.Body.String())
	}
	var response Object
	_ = json.Unmarshal(w.Body.Bytes(), &response)
	if object(object(response["data"])["account"])["username"] != "tester" {
		t.Fatal("account response was not translated")
	}
	cookies := w.Result().Cookies()
	if len(cookies) != 1 || cookies[0].Name != "auth_refresh_token" || cookies[0].Path != "/android-api" || !cookies[0].Secure || !cookies[0].HttpOnly {
		t.Fatal("refresh cookie was not safely scoped")
	}
}
func TestWriteWithoutCSRFNeverReachesUpstream(t *testing.T) {
	calls := 0
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) { calls++ })
	w := request(s, "POST", "/api/auth/login", `{}`, false)
	if w.Code != 403 || calls != 0 {
		t.Fatalf("csrf status=%d upstream=%d", w.Code, calls)
	}
}
func TestSendPreservesIdempotencyAndUsesGRAMMembership(t *testing.T) {
	posts := 0
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/chats/" + testChatID + "/info":
			_ = json.NewEncoder(w).Encode(Object{"chat": Object{"id": testChatID, "kind": "direct"}})
		case "/api/chats/" + testChatID + "/messages":
			posts++
			var body Object
			_ = json.NewDecoder(r.Body).Decode(&body)
			if body["client_message_id"] != testMessageID || body["content"] != "hello" {
				t.Error("idempotency key was changed")
			}
			_ = json.NewEncoder(w).Encode(Object{"id": testMessageID, "content": "hello", "sender": Object{"id": testChatID}})
		default:
			t.Errorf("unexpected path %s", r.URL.Path)
			w.WriteHeader(404)
		}
	})
	w := request(s, "POST", "/api/social/messages/"+testChatID, `{"content":"hello","clientMessageId":"`+testMessageID+`"}`, true)
	if w.Code != 200 || posts != 1 {
		t.Fatalf("send status=%d posts=%d: %s", w.Code, posts, w.Body.String())
	}
}
func TestSecretChatNeverReturnsCiphertextAsPlaintext(t *testing.T) {
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/messages") {
			t.Fatal("secret history must not be fetched")
		}
		_ = json.NewEncoder(w).Encode(Object{"chat": Object{"id": testChatID, "is_secret": true}})
	})
	w := request(s, "GET", "/api/social/messages/"+testChatID, "", false)
	if w.Code != 501 {
		t.Fatalf("secret chat status=%d", w.Code)
	}
}
func TestUnauthorizedCannotReadHistory(t *testing.T) {
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(401)
		_ = json.NewEncoder(w).Encode(Object{"detail": "session expired"})
	})
	w := request(s, "GET", "/api/social/messages/"+testChatID, "", false)
	if w.Code != 401 || !strings.Contains(w.Body.String(), "UNAUTHORIZED") {
		t.Fatal("upstream authentication was bypassed")
	}
}
func TestRefreshRetriesWithRotatedCredentials(t *testing.T) {
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/auth/refresh" {
			http.SetCookie(w, &http.Cookie{Name: "gram_access", Value: "fresh"})
			_ = json.NewEncoder(w).Encode(Object{"user": Object{}})
			return
		}
		cookie, _ := r.Cookie("gram_access")
		if cookie == nil || cookie.Value != "fresh" {
			w.WriteHeader(401)
			_ = json.NewEncoder(w).Encode(Object{"detail": "expired"})
			return
		}
		_ = json.NewEncoder(w).Encode([]any{})
	})
	w := request(s, "GET", "/api/social/messages", "", false)
	if w.Code != 200 {
		t.Fatalf("refresh status=%d", w.Code)
	}
}
func socketRead(t *testing.T, c *websocket.Conn) Object {
	t.Helper()
	_ = c.SetReadDeadline(time.Now().Add(3 * time.Second))
	_, body, err := c.ReadMessage()
	if err != nil {
		t.Fatal(err)
	}
	var frame Object
	if err := msgpack.Unmarshal(body, &frame); err != nil {
		t.Fatal(err)
	}
	return frame
}
func socketWrite(t *testing.T, c *websocket.Conn, kind string, payload Object) {
	t.Helper()
	body, err := msgpack.Marshal(Object{"version": 1, "id": "test", "type": kind, "timestamp": time.Now().UnixMilli(), "payload": payload})
	if err != nil {
		t.Fatal(err)
	}
	if err := c.WriteMessage(websocket.BinaryMessage, body); err != nil {
		t.Fatal(err)
	}
}
func TestSocketTokensAreSingleUseAndRPCRejectsExternalPaths(t *testing.T) {
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/auth/me" {
			t.Errorf("unexpected upstream operation: %s", r.URL.Path)
		}
		_ = json.NewEncoder(w).Encode(Object{"id": testChatID})
	})
	s.tokens["fixture-token"] = socketToken{cookies: []*http.Cookie{{Name: "gram_access", Value: "fixture"}}, expires: time.Now().Add(time.Minute)}
	server := httptest.NewServer(s)
	defer server.Close()
	endpoint := "ws" + strings.TrimPrefix(server.URL, "http") + "/unixproto"
	connection, _, err := websocket.DefaultDialer.Dial(endpoint, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer connection.Close()
	if socketRead(t, connection)["type"] != "hello" {
		t.Fatal("missing hello")
	}
	socketWrite(t, connection, "auth", Object{"token": "fixture-token"})
	if socketRead(t, connection)["type"] != "auth_ok" {
		t.Fatal("missing auth confirmation")
	}
	socketWrite(t, connection, "rpc_container", Object{"calls": []any{Object{"reqId": "bad", "method": "GET", "path": "https://outside.invalid/private"}}})
	reply := socketRead(t, connection)
	encoded, _ := json.Marshal(reply)
	if !bytes.Contains(encoded, []byte("INVALID_REQUEST")) {
		t.Fatal("external RPC path was not rejected")
	}
	// The native reader expects a primitive string here. A JSON error object
	// aborts its reader coroutine and causes a reconnect after every failed RPC.
	results := array(object(reply["payload"])["results"])
	if len(results) != 1 || text(object(results[0])["error"]) == "" {
		t.Fatal("RPC error must be a string")
	}
	socketWrite(t, connection, "rpc_container", Object{"calls": []any{Object{"reqId": "unsupported", "method": "GET", "path": "/api/not-connected"}}})
	reply = socketRead(t, connection)
	results = array(object(reply["payload"])["results"])
	if len(results) != 1 || !strings.HasPrefix(text(object(results[0])["error"]), "NOT_IMPLEMENTED:") {
		t.Fatal("upstream RPC errors must keep the native string contract")
	}
	socketWrite(t, connection, "ping_delay_disconnect", Object{"pingId": "probe", "disconnectDelayMs": 4000})
	if socketRead(t, connection)["type"] != "pong" {
		t.Fatal("socket stopped after a failed RPC")
	}
	second, _, err := websocket.DefaultDialer.Dial(endpoint, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer second.Close()
	_ = socketRead(t, second)
	socketWrite(t, second, "auth", Object{"token": "fixture-token"})
	if socketRead(t, second)["type"] != "auth_error" {
		t.Fatal("socket token replay was accepted")
	}
}

func TestSocketRPCPreservesHTTPEnvelope(t *testing.T) {
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/auth/me":
			_ = json.NewEncoder(w).Encode(Object{"id": testChatID})
		case "/api/feed":
			_ = json.NewEncoder(w).Encode([]any{Object{"id": testMessageID, "content": "fixture", "likes_count": 7, "author": Object{"id": testChatID, "username": "tester"}}})
		default:
			t.Errorf("unexpected upstream operation: %s", r.URL.Path)
			w.WriteHeader(404)
		}
	})
	s.tokens["fixture-token"] = socketToken{cookies: []*http.Cookie{{Name: "gram_access", Value: "fixture"}}, expires: time.Now().Add(time.Minute)}
	server := httptest.NewServer(s)
	defer server.Close()
	connection, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(server.URL, "http")+"/unixproto", nil)
	if err != nil {
		t.Fatal(err)
	}
	defer connection.Close()
	_ = socketRead(t, connection)
	socketWrite(t, connection, "auth", Object{"token": "fixture-token"})
	if socketRead(t, connection)["type"] != "auth_ok" {
		t.Fatal("missing auth confirmation")
	}
	for _, path := range []string{"/api/social/feed", "/api/not-connected"} {
		httpResponse := request(s, "GET", path, "", false)
		var expected Object
		if err := json.Unmarshal(httpResponse.Body.Bytes(), &expected); err != nil {
			t.Fatal(err)
		}
		socketWrite(t, connection, "rpc_container", Object{"calls": []any{Object{"reqId": "fixture", "method": "GET", "path": path}}})
		reply := socketRead(t, connection)
		result := object(array(object(reply["payload"])["results"])[0])
		actualJSON, _ := json.Marshal(result["data"])
		expectedJSON, _ := json.Marshal(expected)
		if !bytes.Equal(actualJSON, expectedJSON) {
			t.Fatalf("RPC data must contain the complete HTTP envelope for %s: got %s, expected %s", path, actualJSON, expectedJSON)
		}
		if path == "/api/social/feed" {
			feed := array(object(object(result["data"])["data"])["feed"])
			if len(feed) != 1 {
				t.Fatal("native envelope unwrapping lost the post")
			}
			if integer(object(feed[0])["likesCount"]) != 7 {
				t.Fatalf("RPC changed an integer to %T", object(feed[0])["likesCount"])
			}
		}
	}
}
