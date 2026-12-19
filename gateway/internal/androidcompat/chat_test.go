package androidcompat

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
)

func TestNativeChatContracts(t *testing.T) {
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) { t.Fatal("unexpected upstream request") })
	raw := Object{"id": testMessageID, "content": "reply", "sender": Object{"id": testChatID},
		"reply_to":  Object{"id": testChatID, "content": "original", "sender_name": "Sender"},
		"reactions": []any{Object{"emoji": "🎁", "count": 1, "mine": true, "users": []any{Object{"id": testChatID, "display_name": "Viewer"}}}},
		"media_url": "/media/chats/fixture.png", "media_kind": "image"}
	m := s.message(raw)
	if m["comments"] != nil {
		t.Fatal("native optional comments must be an object or null, never a count")
	}
	if object(m["replyTo"])["authorName"] != "Sender" || !boolean(object(array(m["reactions"])[0])["reactedByViewer"]) {
		t.Fatal("reply/reaction lost")
	}
	if object(m["media"])["url"] != "https://imlarp.xyz/android-api/media/chats/fixture.png" {
		t.Fatal("chat attachment must use authenticated preview media")
	}
	for _, kind := range []string{"group", "channel", "saved"} {
		payload := s.snapshot(Object{"id": testChatID, "kind": kind, "title": "Fixture"}, nil, nil)
		if payload["peer"] == nil {
			t.Fatalf("%s native peer cannot be null", kind)
		}
	}
}

func TestChatRealtimeDeleteAndRead(t *testing.T) {
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) { t.Fatal("unexpected request") })
	name, data := s.chatRealtimeEvent(testChatID, "viewer", Object{"type": "message_deleted", "message_id": testMessageID})
	if name != "message:deleted" || len(array(data["messageIds"])) != 1 {
		t.Fatal("native delete event lost")
	}
	name, _ = s.chatRealtimeEvent(testChatID, "viewer", Object{"type": "chat_read", "user_id": "viewer"})
	if name != "" {
		t.Fatal("own read acknowledgement cannot imply recipient read")
	}
	name, data = s.chatRealtimeEvent(testChatID, "viewer", Object{"type": "chat_read", "user_id": "peer", "at": "2026-12-04T11:00:00Z"})
	if name != "message:read" || data["at"] != "2026-12-04T11:00:00Z" {
		t.Fatal("peer read acknowledgement lost")
	}
}

func TestChatPaginationUsesNativeBeforeAndExactBoundary(t *testing.T) {
	for _, count := range []int{1, 2} {
		s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
			if strings.HasSuffix(r.URL.Path, "/info") {
				_ = json.NewEncoder(w).Encode(Object{"chat": Object{"id": testChatID}})
				return
			}
			if r.URL.Query().Get("before") != testMessageID || r.URL.Query().Get("limit") != "2" {
				t.Fatal("native cursor/limit lost")
			}
			values := []any{}
			for i := 0; i < count; i++ {
				values = append(values, Object{"id": testChatID, "content": "older", "sender": Object{"id": testChatID}})
			}
			_ = json.NewEncoder(w).Encode(values)
		})
		w := request(s, "GET", "/api/social/messages/"+testChatID+"?before="+testMessageID+"&limit=1", "", false)
		var envelope Object
		_ = json.Unmarshal(w.Body.Bytes(), &envelope)
		payload := object(envelope["data"])
		if w.Code != 200 || len(array(payload["messages"])) != 1 || boolean(object(payload["messagesPageInfo"])["hasMore"]) != (count > 1) {
			t.Fatalf("pagination boundary failed for %d rows: %s", count, w.Body.String())
		}
	}
}

func TestChatMessageActionsValidateBeforeMutation(t *testing.T) {
	mutations := 0
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/info") {
			_ = json.NewEncoder(w).Encode(Object{"chat": Object{"id": testChatID}})
			return
		}
		mutations++
	})
	for action, body := range map[string]string{"edit": `{"messageId":"bad"}`, "reactions": `{"messageId":"bad"}`, "delete": `{"messageIds":["` + testMessageID + `","bad"]}`} {
		w := request(s, "POST", "/api/social/messages/"+testChatID+"/"+action, body, true)
		if w.Code != 400 || mutations != 0 {
			t.Fatalf("%s validation mutated upstream", action)
		}
	}
}

func TestChatEditAndReactionUseGRAMMessageAuthorization(t *testing.T) {
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/info") {
			_ = json.NewEncoder(w).Encode(Object{"chat": Object{"id": testChatID}})
			return
		}
		if !strings.HasPrefix(r.URL.Path, "/api/chats/"+testChatID+"/messages/"+testMessageID) {
			t.Fatalf("incorrect message route %s", r.URL.Path)
		}
		var body Object
		_ = json.NewDecoder(r.Body).Decode(&body)
		if strings.HasSuffix(r.URL.Path, "/reactions") {
			if r.Method != "POST" || body["emoji"] != "🎁" {
				t.Fatal("reaction payload changed")
			}
			_ = json.NewEncoder(w).Encode(Object{"reactions": []any{Object{"mine": true}}})
		} else {
			if r.Method != "PATCH" || body["content"] != "edited" {
				t.Fatal("edit payload changed")
			}
			w.WriteHeader(403)
			_ = json.NewEncoder(w).Encode(Object{"detail": "only author"})
		}
	})
	w := request(s, "POST", "/api/social/messages/"+testChatID+"/edit", `{"messageId":"`+testMessageID+`","content":"edited"}`, true)
	if w.Code != 403 {
		t.Fatal("upstream author restriction was bypassed")
	}
	w = request(s, "POST", "/api/social/messages/"+testChatID+"/reactions", `{"messageId":"`+testMessageID+`","emoji":"🎁"}`, true)
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"reacted":true`) {
		t.Fatal("native reaction result mismatch")
	}
}
