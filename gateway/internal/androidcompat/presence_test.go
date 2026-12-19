package androidcompat

import (
	"encoding/json"
	"net/http"
	"testing"
)

func TestPresenceUsesGRAMPrivacyFilteredBatch(t *testing.T) {
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/users/presence" || r.URL.Query().Get("ids") != testChatID+","+testMessageID {
			t.Errorf("unexpected presence query %s", r.URL)
		}
		_, _ = w.Write([]byte(`[{"user_id":"` + testChatID + `","is_online":false,"last_seen_at":null}]`))
	})
	response := request(s, "GET", "/api/social/presence?ids="+testChatID+","+testMessageID, "", false)
	var envelope Object
	_ = json.Unmarshal(response.Body.Bytes(), &envelope)
	readings := object(object(envelope["data"])["presence"])
	if response.Code != 200 || len(readings) != 1 || object(readings[testChatID])["online"] != false || object(readings[testChatID])["lastSeenAt"] != nil {
		t.Fatalf("presence privacy changed: %s", response.Body.String())
	}
}
