package androidcompat

import (
	"encoding/json"
	"net/http"
	"testing"
)

func TestNativeFollowTogglePreservesPendingStateAndRealCounts(t *testing.T) {
	for _, private := range []bool{false, true} {
		following, pending, count := false, false, 7
		s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/api/users/test" && r.Method == http.MethodGet {
				_ = json.NewEncoder(w).Encode(Object{"is_following": following, "follow_requested": pending})
				return
			}
			if r.URL.Path != "/api/users/test/follow" {
				t.Fatalf("unexpected path: %s", r.URL.Path)
			}
			switch r.Method {
			case http.MethodPost:
				if private {
					pending = true
				} else {
					following = true
					count++
				}
			case http.MethodDelete:
				if following {
					count--
				}
				following, pending = false, false
			default:
				t.Fatal("unexpected mutation")
			}
			_ = json.NewEncoder(w).Encode(Object{"is_following": following, "requested": pending, "followers_count": count, "following_count": 3})
		})
		for press := 0; press < 2; press++ {
			response := request(s, http.MethodPost, "/api/social/users/test/follow", `{}`, true)
			var envelope Object
			_ = json.Unmarshal(response.Body.Bytes(), &envelope)
			state := object(envelope["data"])
			if response.Code != http.StatusOK || state["following"] != following || state["isFollowing"] != following || state["requested"] != pending || state["followersCount"] != float64(count) {
				t.Fatalf("private=%v press=%d wrong follow state: %s", private, press, response.Body.String())
			}
		}
		if following || pending || count != 7 {
			t.Fatal("second native toggle did not withdraw")
		}
	}
}

func TestFollowRequestsUseRequestIDsAndEnforceAction(t *testing.T) {
	mutations := []string{}
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet && r.URL.Path == "/api/users/me/follow-requests" {
			_ = json.NewEncoder(w).Encode([]any{Object{"id": testMessageID, "user": Object{"id": testChatID, "username": "fixture", "display_name": "Fixture"}}})
			return
		}
		if r.URL.Path != "/api/users/me/follow-requests/"+testMessageID {
			t.Fatalf("wrong request id: %s", r.URL.Path)
		}
		mutations = append(mutations, r.Method)
		_ = json.NewEncoder(w).Encode(Object{"is_following": true, "followers_count": 5})
	})
	response := request(s, http.MethodGet, "/api/social/follow-requests", "", false)
	var envelope Object
	_ = json.Unmarshal(response.Body.Bytes(), &envelope)
	rows := array(object(envelope["data"])["requests"])
	if len(rows) != 1 || object(rows[0])["id"] != testMessageID || object(rows[0])["verificationBadge"] != "NONE" {
		t.Fatalf("wrong request payload: %s", response.Body.String())
	}
	for _, action := range []string{"accept", "decline"} {
		response = request(s, http.MethodPost, "/api/social/follow-requests/"+testMessageID, `{"action":"`+action+`"}`, true)
		if response.Code != http.StatusOK {
			t.Fatal(response.Body.String())
		}
	}
	invalid := request(s, http.MethodPost, "/api/social/follow-requests/"+testMessageID, `{"action":"approve-all"}`, true)
	if invalid.Code != http.StatusBadRequest || len(mutations) != 2 || mutations[0] != http.MethodPost || mutations[1] != http.MethodDelete {
		t.Fatalf("unexpected mutations: %#v", mutations)
	}
}

func TestBlockedListUsesCurrentAccountWithoutChangingFollowCounters(t *testing.T) {
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/users/me/blocked" {
			t.Fatalf("unexpected path: %s", r.URL.Path)
		}
		_ = json.NewEncoder(w).Encode([]any{Object{"id": testChatID, "username": "blocked", "display_name": "Blocked"}})
	})
	response := request(s, http.MethodGet, "/api/social/blocks", "", false)
	var envelope Object
	_ = json.Unmarshal(response.Body.Bytes(), &envelope)
	if response.Code != http.StatusOK || len(array(object(envelope["data"])["blocked"])) != 1 {
		t.Fatal(response.Body.String())
	}
}
