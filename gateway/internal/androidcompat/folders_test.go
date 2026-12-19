package androidcompat

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
)

const (
	folderA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
	folderB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
)

// A small in-memory GRAM: folders ordered by position, a chat may sit in several.
type folderStore struct {
	t       *testing.T
	members map[string][]string
	writes  []string
}

func (f *folderStore) handler(w http.ResponseWriter, r *http.Request) {
	switch {
	case r.URL.Path == "/api/chats/folders" && r.Method == http.MethodGet:
		out := []any{}
		for position, id := range []string{folderA, folderB} {
			chats := []any{}
			for _, chat := range f.members[id] {
				chats = append(chats, chat)
			}
			out = append(out, Object{"id": id, "title": "Folder " + id[:1], "position": position, "chat_ids": chats})
		}
		_ = json.NewEncoder(w).Encode(out)
	case strings.HasPrefix(r.URL.Path, "/api/chats/folders/") && strings.Contains(r.URL.Path, "/chats/"):
		parts := strings.Split(strings.TrimPrefix(r.URL.Path, "/api/chats/folders/"), "/")
		folder, chat := parts[0], parts[2]
		f.writes = append(f.writes, r.Method+" "+folder[:1])
		kept := []string{}
		for _, id := range f.members[folder] {
			if id != chat {
				kept = append(kept, id)
			}
		}
		if r.Method == http.MethodPut {
			kept = append(kept, chat)
		}
		f.members[folder] = kept
		_ = json.NewEncoder(w).Encode(Object{"id": folder})
	case r.URL.Path == "/api/chats/"+testChatID+"/state" && r.Method == http.MethodPatch:
		var body Object
		_ = json.NewDecoder(r.Body).Decode(&body)
		if _, leaked := body["folderId"]; leaked {
			f.t.Fatal("folderId must not be sent to the state endpoint")
		}
		_ = json.NewEncoder(w).Encode(Object{"id": testChatID, "kind": "direct"})
	case r.URL.Path == "/api/chats/"+testChatID+"/info":
		_ = json.NewEncoder(w).Encode(Object{"chat": Object{"id": testChatID, "kind": "direct"}})
	default:
		f.t.Fatalf("unexpected upstream %s %s", r.Method, r.URL.Path)
	}
}

func TestNativeFolderListUsesTitleAndPosition(t *testing.T) {
	store := &folderStore{t: t, members: map[string][]string{}}
	s := testAdapter(t, store.handler)
	response := request(s, http.MethodGet, "/api/social/messages/folders", "", false)
	var envelope Object
	_ = json.Unmarshal(response.Body.Bytes(), &envelope)
	folders := array(object(envelope["data"])["folders"])
	if response.Code != http.StatusOK || len(folders) != 2 || object(folders[0])["name"] != "Folder a" ||
		object(folders[1])["position"] != float64(1) {
		t.Fatalf("native folder schema lost: %s", response.Body.String())
	}
}

func TestNativeFolderMoveIsRealAndReadBack(t *testing.T) {
	store := &folderStore{t: t, members: map[string][]string{folderA: {testChatID}}}
	s := testAdapter(t, store.handler)
	folderOf := func(response string) any {
		var envelope Object
		_ = json.Unmarshal([]byte(response), &envelope)
		return object(object(envelope["data"])["conversation"])["folderId"]
	}
	moved := request(s, http.MethodPatch, "/api/social/messages/"+testChatID+"/state", `{"folderId":"`+folderB+`"}`, true)
	if moved.Code != http.StatusOK || folderOf(moved.Body.String()) != folderB {
		t.Fatalf("move not reported: %s", moved.Body.String())
	}
	if len(store.members[folderA]) != 0 || len(store.members[folderB]) != 1 || store.writes[0] != "PUT b" {
		t.Fatalf("move must add to the target before leaving the old folder: %#v %#v", store.members, store.writes)
	}
	cleared := request(s, http.MethodPatch, "/api/social/messages/"+testChatID+"/state", `{"folderId":null}`, true)
	if cleared.Code != http.StatusOK || folderOf(cleared.Body.String()) != nil || len(store.members[folderB]) != 0 {
		t.Fatalf("folder not cleared: %s %#v", cleared.Body.String(), store.members)
	}
	before := len(store.writes)
	if bad := request(s, http.MethodPatch, "/api/social/messages/"+testChatID+"/state", `{"folderId":"not-a-folder"}`, true); bad.Code != http.StatusBadRequest || len(store.writes) != before {
		t.Fatal("invalid folder id reached the API")
	}
}

func TestUnsupportedFolderOperationsAreNotFakeSuccesses(t *testing.T) {
	s := testAdapter(t, func(http.ResponseWriter, *http.Request) { t.Fatal("unsupported folder action reached the API") })
	for _, tc := range []struct{ method, path, body string }{
		{http.MethodPatch, "/api/social/messages/folders/reorder", `{"folderIds":[]}`},
		{http.MethodPatch, "/api/social/messages/folders/" + folderA, `{"name":"Renamed"}`},
	} {
		if response := request(s, tc.method, tc.path, tc.body, true); response.Code != http.StatusNotImplemented {
			t.Fatalf("%s %s answered %d", tc.method, tc.path, response.Code)
		}
	}
}

func TestScheduledSendIsRefusedInsteadOfSentNow(t *testing.T) {
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/messages") {
			t.Fatal("scheduled message was delivered immediately")
		}
		_ = json.NewEncoder(w).Encode(Object{"chat": Object{"id": testChatID, "kind": "direct"}})
	})
	response := request(s, http.MethodPost, "/api/social/messages/"+testChatID, `{"content":"later","scheduledAt":"2030-01-01T10:00:00Z"}`, true)
	if response.Code != http.StatusNotImplemented {
		t.Fatalf("status=%d", response.Code)
	}
}
