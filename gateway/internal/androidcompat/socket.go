package androidcompat

import (
	"bytes"
	"context"
	"encoding/json"
	"log"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
	"github.com/vmihailenco/msgpack/v5"
)

type nativeSocket struct {
	server      *Server
	connection  *websocket.Conn
	writeMu     sync.Mutex
	seq         int64
	credentials socketToken
	ctx         context.Context
	cancel      context.CancelFunc
	rooms       map[string]*roomBridge
	roomMu      sync.Mutex
}
type roomBridge struct {
	connection *websocket.Conn
	cancel     context.CancelFunc
}
type recordedResponse struct {
	header http.Header
	body   bytes.Buffer
	status int
}

func (r *recordedResponse) Header() http.Header    { return r.header }
func (r *recordedResponse) WriteHeader(status int) { r.status = status }
func (r *recordedResponse) Write(data []byte) (int, error) {
	if r.status == 0 {
		r.status = 200
	}
	return r.body.Write(data)
}
func normalize(value any) any {
	switch v := value.(type) {
	case json.Number:
		if n, err := v.Int64(); err == nil {
			return n
		}
		n, _ := v.Float64()
		return n
	case map[string]any:
		result := Object{}
		for k, item := range v {
			result[k] = normalize(item)
		}
		return result
	case []any:
		result := make([]any, len(v))
		for i, item := range v {
			result[i] = normalize(item)
		}
		return result
	default:
		return value
	}
}
func (c *nativeSocket) send(kind string, payload any, ack any) error {
	c.writeMu.Lock()
	defer c.writeMu.Unlock()
	c.seq++
	frame := Object{"version": 1, "id": randomToken(), "type": kind, "timestamp": time.Now().UnixMilli(), "seq": c.seq, "payload": normalize(payload)}
	if ack != nil {
		frame["ack"] = ack
	}
	encoded, err := msgpack.Marshal(frame)
	if err != nil {
		return err
	}
	_ = c.connection.SetWriteDeadline(time.Now().Add(10 * time.Second))
	return c.connection.WriteMessage(websocket.BinaryMessage, encoded)
}
func (s *Server) serveSocket(w http.ResponseWriter, r *http.Request) {
	select {
	case s.connections <- struct{}{}:
		defer func() { <-s.connections }()
	default:
		s.fail(w, 503, "BUSY", "Повторите подключение позже")
		return
	}
	upgrader := websocket.Upgrader{HandshakeTimeout: 10 * time.Second, CheckOrigin: func(r *http.Request) bool {
		return r.Header.Get("Origin") == "" || r.Header.Get("Origin") == s.publicOrigin
	}}
	connection, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	ctx, cancel := context.WithCancel(r.Context())
	c := &nativeSocket{server: s, connection: connection, ctx: ctx, cancel: cancel, rooms: map[string]*roomBridge{}}
	defer func() {
		cancel()
		c.roomMu.Lock()
		for _, room := range c.rooms {
			room.cancel()
			if room.connection != nil {
				_ = room.connection.Close()
			}
		}
		c.roomMu.Unlock()
		_ = connection.Close()
	}()
	connection.SetReadLimit(128 << 10)
	_ = connection.SetReadDeadline(time.Now().Add(15 * time.Second))
	if c.send("hello", Object{"protocolVersion": 16, "layer": 1, "serverTime": time.Now().UnixMilli()}, nil) != nil {
		return
	}
	authenticated := false
	for {
		kind, raw, err := connection.ReadMessage()
		if err != nil {
			if closed, ok := err.(*websocket.CloseError); ok {
				log.Printf("android_socket closed authenticated=%t code=%d reason=%q", authenticated, closed.Code, closed.Text)
			} else {
				log.Printf("android_socket closed authenticated=%t read_error=true", authenticated)
			}
			return
		}
		if kind != websocket.BinaryMessage {
			log.Print("android_socket invalid_message_type")
			return
		}
		var frame Object
		if msgpack.Unmarshal(raw, &frame) != nil {
			log.Print("android_socket invalid_msgpack")
			return
		}
		payload := object(frame["payload"])
		if !authenticated {
			if text(frame["type"]) == "hello" {
				continue
			}
			if text(frame["type"]) != "auth" {
				return
			}
			token := text(payload["token"])
			s.mu.Lock()
			credentials, found := s.tokens[token]
			delete(s.tokens, token)
			s.mu.Unlock()
			if !found || time.Now().After(credentials.expires) {
				log.Print("android_socket token_refused")
				_ = c.send("auth_error", Object{"code": "UNAUTHORIZED"}, frame["id"])
				return
			}
			me, err := s.upstreamRequest(ctx, "GET", "/api/auth/me", nil, credentials.cookies)
			if err != nil || me.status != 200 {
				return
			}
			credentials.user = object(me.data)
			c.credentials = credentials
			authenticated = true
			if c.send("auth_ok", Object{"userId": credentials.user["id"], "session": Object{"sessionId": randomToken(), "resumed": false, "done": true}}, frame["id"]) != nil {
				return
			}
			log.Print("android_socket authenticated")
			go c.revalidate()
			continue
		}
		_ = connection.SetReadDeadline(time.Now().Add(90 * time.Second))
		log.Printf("android_socket received type=%q", text(frame["type"]))
		switch text(frame["type"]) {
		case "ping", "ping_delay_disconnect":
			if c.send("pong", payload, frame["id"]) != nil {
				return
			}
		case "join_room":
			room := text(payload["room"])
			if strings.HasPrefix(room, "chat:") && identifier.MatchString(strings.TrimPrefix(room, "chat:")) {
				go c.joinChat(room)
			}
		case "leave_room":
			room := text(payload["room"])
			c.roomMu.Lock()
			if upstream := c.rooms[room]; upstream != nil {
				upstream.cancel()
				if upstream.connection != nil {
					_ = upstream.connection.Close()
				}
				delete(c.rooms, room)
			}
			c.roomMu.Unlock()
			_ = c.send("room_left", Object{"room": room}, frame["id"])
		case "rpc_container":
			c.rpc(payload, frame["id"])
		case "presence_state", "ack", "msgs_ack", "rpc_drop_answer":
		default:
			_ = c.send("error", Object{"code": "UNSUPPORTED_FRAME"}, frame["id"])
		}
	}
}
func (c *nativeSocket) revalidate() {
	ticker := time.NewTicker(30 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-c.ctx.Done():
			return
		case <-ticker.C:
			ctx, cancel := context.WithTimeout(c.ctx, 5*time.Second)
			res, err := c.server.upstreamRequest(ctx, "GET", "/api/auth/me", nil, c.credentials.cookies)
			cancel()
			if err != nil || res.status != 200 {
				_ = c.connection.Close()
				return
			}
		}
	}
}
func (c *nativeSocket) rpc(payload Object, ack any) {
	calls := array(payload["calls"])
	if len(calls) > 24 {
		_ = c.send("error", Object{"code": "CONTAINER_TOO_LARGE"}, ack)
		return
	}
	results := []any{}
	for _, value := range calls {
		call := object(value)
		method := text(call["method"])
		path := text(call["path"])
		allowedMethod := method == "GET" || method == "POST" || method == "PATCH" || method == "DELETE" || method == "PUT"
		if !allowedMethod || !strings.HasPrefix(path, "/api/") || strings.Contains(path, "..") || strings.Contains(path, "://") {
			results = append(results, Object{"reqId": call["reqId"], "ok": false, "status": 400, "error": "INVALID_REQUEST: Некорректный путь"})
			continue
		}
		body := object(call["body"])
		if encoded, ok := call["body"].(string); ok {
			decoder := json.NewDecoder(strings.NewReader(encoded))
			decoder.UseNumber()
			if decoder.Decode(&body) != nil {
				results = append(results, Object{"reqId": call["reqId"], "ok": false, "status": 400, "error": "INVALID_REQUEST: Некорректный запрос"})
				continue
			}
		}
		request, err := http.NewRequestWithContext(c.ctx, method, path, nil)
		if err != nil {
			results = append(results, Object{"reqId": call["reqId"], "ok": false, "status": 400, "error": "INVALID_REQUEST: Некорректный путь"})
			continue
		}
		for _, cookie := range c.credentials.cookies {
			request.AddCookie(cookie)
		}
		response := &recordedResponse{header: http.Header{}}
		c.server.route(response, request, request.URL.Path, body)
		var envelope Object
		// Preserve integer literals for the native Kotlin Int/Long serializers.
		// json.Unmarshal into any converts 10 to float64, which MessagePack sends
		// as 10.0; the native JSON tree decoder rejects it as a gift numericId.
		decoder := json.NewDecoder(bytes.NewReader(response.body.Bytes()))
		decoder.UseNumber()
		_ = decoder.Decode(&envelope)
		var rpcError any
		if response.status >= 400 {
			rpcError = firstText(object(envelope["error"])["code"], "REQUEST_FAILED") + ": " + firstText(object(envelope["error"])["message"], "Ошибка запроса")
		}
		log.Printf("android_socket rpc method=%s path=%s status=%d", method, request.URL.Path, response.status)
		// The Android dispatcher unwraps data.error/data.data exactly as for HTTP.
		// Sending the inner payload here loses that envelope and turns successful
		// profile feeds and gift details into native NOT_FOUND failures.
		results = append(results, Object{"reqId": call["reqId"], "ok": response.status < 400, "status": response.status, "data": envelope, "error": rpcError})
	}
	_ = c.send("rpc_result", Object{"results": results}, ack)
}
func (c *nativeSocket) joinChat(room string) {
	chatID := strings.TrimPrefix(room, "chat:")
	roomContext, cancel := context.WithCancel(c.ctx)
	defer cancel()
	slot := &roomBridge{cancel: cancel}
	c.roomMu.Lock()
	if _, found := c.rooms[room]; found {
		c.roomMu.Unlock()
		return
	}
	if len(c.rooms) >= 16 {
		c.roomMu.Unlock()
		return
	}
	c.rooms[room] = slot
	c.roomMu.Unlock()
	defer func() {
		c.roomMu.Lock()
		if c.rooms[room] == slot {
			delete(c.rooms, room)
		}
		c.roomMu.Unlock()
	}()
	check, err := c.server.upstreamRequest(roomContext, "GET", "/api/chats/"+chatID+"/info", nil, c.credentials.cookies)
	if err != nil || check.status != 200 {
		return
	}
	chat := object(object(check.data)["chat"])
	if boolean(chat["is_secret"]) || text(chat["kind"]) == "secret" {
		return
	}
	target := *c.server.upstream
	target.Scheme = "ws"
	if c.server.upstream.Scheme == "https" {
		target.Scheme = "wss"
	}
	target.Path = "/ws/chats/" + chatID
	headers := http.Header{"Origin": []string{c.server.publicOrigin}}
	cookieRequest := &http.Request{Header: http.Header{}}
	for _, cookie := range c.credentials.cookies {
		cookieRequest.AddCookie(cookie)
	}
	headers.Set("Cookie", cookieRequest.Header.Get("Cookie"))
	upstream, response, err := websocket.DefaultDialer.DialContext(roomContext, target.String(), headers)
	if response != nil && response.Body != nil {
		_ = response.Body.Close()
	}
	if err != nil {
		return
	}
	defer upstream.Close()
	c.roomMu.Lock()
	if roomContext.Err() != nil || c.rooms[room] != slot {
		c.roomMu.Unlock()
		return
	}
	slot.connection = upstream
	c.roomMu.Unlock()
	if c.send("room_joined", Object{"room": room}, nil) != nil {
		return
	}
	var pts int64
	for {
		var event Object
		if upstream.ReadJSON(&event) != nil {
			return
		}
		name, payload := c.server.chatRealtimeEvent(chatID, text(c.credentials.user["id"]), event)
		if name != "" {
			pts++
			if c.send("realtime_event", Object{"event": name, "data": payload, "ts": time.Now().UnixMilli(), "pts": pts, "ptsCount": 1, "boxKey": room}, nil) != nil {
				return
			}
		}
	}
}

func (s *Server) chatRealtimeEvent(chatID, viewerID string, event Object) (string, Object) {
	switch text(event["type"]) {
	case "message":
		raw := object(event["message"])
		return "message:new", Object{"conversationId": chatID, "message": s.message(raw), "senderName": object(raw["sender"])["display_name"], "selfEcho": text(raw["sender_id"]) == viewerID}
	case "message_deleted":
		id := text(event["message_id"])
		if identifier.MatchString(id) {
			return "message:deleted", Object{"conversationId": chatID, "messageIds": []any{id}}
		}
	case "chat_read":
		// A user's own read acknowledgement cannot mark their outgoing messages
		// as read by the recipient.
		if text(event["user_id"]) != "" && text(event["user_id"]) != viewerID {
			return "message:read", Object{"conversationId": chatID, "at": event["at"]}
		}
	}
	return "", nil
}
