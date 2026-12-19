package androidcompat

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"testing"
)

func TestBotsMapNativeContracts(t *testing.T) {
	bot := Object{"id": testChatID, "user_id": testMessageID, "username": "fixture_bot", "display_name": "Fixture bot", "avatar_url": nil,
		"about": "About", "description": "Description", "token_id": folderA, "commands": []any{Object{"command": "help", "description": "Help"}},
		"webhook_url": nil, "privacy_mode": true, "can_join_groups": false, "active": true, "created_at": "2026-12-05T10:00:00Z",
		"verification_badge": nil, "verification_status": "UNVERIFIED", "blocked": false, "blocked_reason": nil}
	var forwarded Object
	s := testAdapter(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost || r.Method == http.MethodPatch {
			_ = json.NewDecoder(r.Body).Decode(&forwarded)
		}
		switch r.Method + " " + r.URL.Path {
		case "GET /api/bots":
			_ = json.NewEncoder(w).Encode([]any{bot})
		case "GET /api/bots/check-username":
			if r.URL.Query().Get("username") != "fixture" {
				t.Fatal("username lost")
			}
			_ = json.NewEncoder(w).Encode(Object{"status": "available", "username": "fixture_bot"})
		case "POST /api/bots", "POST /api/bots/" + testChatID + "/token":
			_ = json.NewEncoder(w).Encode(Object{"bot": bot, "token": "synthetic-not-a-credential"})
		case "PATCH /api/bots/" + testChatID:
			_ = json.NewEncoder(w).Encode(bot)
		case "GET /api/bots/" + testChatID + "/revenue":
			_ = json.NewEncoder(w).Encode(Object{"total_stars": 50, "available_stars": 10, "pending_stars": 0, "withdrawn_stars": 40, "hold_days": 0, "next_unlock_at": nil})
		case "POST /api/bots/" + testChatID + "/withdraw":
			_ = json.NewEncoder(w).Encode(Object{"withdrawn": 10, "balance": 0})
		case "DELETE /api/bots/" + testChatID:
			_ = json.NewEncoder(w).Encode(Object{"detail": "bot_deleted"})
		default:
			t.Fatalf("unexpected %s %s", r.Method, r.URL.Path)
		}
	})
	fixtures := map[string]Object{}
	fixtures["BotsPayload"] = decodeData(t, request(s, http.MethodGet, "/api/bots", "", false).Body.Bytes())
	if got := object(array(fixtures["BotsPayload"]["bots"])[0]); got["userId"] != testMessageID || got["canJoinGroups"] != false {
		t.Fatalf("list: %#v", got)
	}
	fixtures["BotUsernamePayload"] = decodeData(t, request(s, http.MethodGet, "/api/bots/check-username?username=fixture", "", false).Body.Bytes())
	fixtures["BotWithTokenPayload"] = decodeData(t, request(s, http.MethodPost, "/api/bots", `{"usernameBase":"fixture","displayName":"Fixture","about":"About"}`, true).Body.Bytes())
	if forwarded["username_base"] != "fixture" || forwarded["display_name"] != "Fixture" {
		t.Fatalf("create: %#v", forwarded)
	}
	fixtures["BotEnvelope"] = decodeData(t, request(s, http.MethodPatch, "/api/bots/"+testChatID, `{"commands":[{"command":"help","description":"Help"}],"privacyMode":false,"canJoinGroups":false,"active":false}`, true).Body.Bytes())
	if forwarded["privacy_mode"] != false || forwarded["can_join_groups"] != false || forwarded["active"] != false || len(array(forwarded["commands"])) != 1 {
		t.Fatalf("patch lost false or commands: %#v", forwarded)
	}
	request(s, http.MethodPost, "/api/bots/"+testChatID+"/token", "", true)
	fixtures["BotRevenuePayload"] = decodeData(t, request(s, http.MethodGet, "/api/bots/"+testChatID+"/revenue", "", false).Body.Bytes())
	fixtures["BotWithdrawPayload"] = decodeData(t, request(s, http.MethodPost, "/api/bots/"+testChatID+"/withdraw", `{"amountStars":10}`, true).Body.Bytes())
	if forwarded["amount_stars"] != float64(10) {
		t.Fatalf("withdraw: %#v", forwarded)
	}
	request(s, http.MethodDelete, "/api/bots/"+testChatID, "", true)
	if out := os.Getenv("GRAM_PROBE_OUT"); out != "" {
		for name, value := range fixtures {
			encoded, err := json.Marshal(value)
			if err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(out, name+".json"), encoded, 0o600); err != nil {
				t.Fatal(err)
			}
		}
	}
}
