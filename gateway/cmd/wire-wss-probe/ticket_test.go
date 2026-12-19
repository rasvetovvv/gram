package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestMintBoundTicketUsesPublicAPIAndHandshakeBinding(t *testing.T) {
	binding := bytes.Repeat([]byte{7}, sha256.Size)
	digest := sha256.Sum256(binding)
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != "/api/auth/wire-ticket" {
			t.Errorf("unexpected request: %s %s", r.Method, r.URL.Path)
		}
		if r.Header.Get("Authorization") != "Bearer access-secret" || r.Header.Get("Origin") != "https://imlarp.xyz" {
			t.Error("authentication or origin header is missing")
		}
		if r.Header.Get("X-Gram-Wire-Channel-Binding") != base64.RawURLEncoding.EncodeToString(digest[:]) {
			t.Error("ticket is not bound to the completed handshake")
		}
		fmt.Fprint(w, `{"ticket":"bound-ticket","expires_in":60}`)
	}))
	defer server.Close()
	endpoint := "wss" + strings.TrimPrefix(server.URL, "https") + "/wire"
	ticket, err := mintBoundTicket(server.Client(), endpoint, "https://imlarp.xyz", "access-secret", binding)
	if err != nil || ticket != "bound-ticket" {
		t.Fatalf("ticket request failed: %v", err)
	}
}

func TestMintBoundTicketRefusesRedirectsAndInvalidResponses(t *testing.T) {
	for _, test := range []struct {
		name   string
		status int
		body   string
	}{
		{"redirect", http.StatusTemporaryRedirect, "credential must not be forwarded"},
		{"refused", http.StatusUnauthorized, "access-secret"},
		{"malformed", http.StatusOK, "access-secret"},
		{"missing", http.StatusOK, `{}`},
		{"multiline", http.StatusOK, `{"ticket":"one\ntwo"}`},
		{"oversized", http.StatusOK, strings.Repeat("x", 2*maxTicketBytes+1)},
	} {
		t.Run(test.name, func(t *testing.T) {
			requests := 0
			server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				requests++
				w.Header().Set("Location", "/redirect-target")
				w.WriteHeader(test.status)
				fmt.Fprint(w, test.body)
			}))
			defer server.Close()
			endpoint := "wss" + strings.TrimPrefix(server.URL, "https") + "/wire"
			_, err := mintBoundTicket(server.Client(), endpoint, "https://imlarp.xyz", "access-secret", bytes.Repeat([]byte{7}, sha256.Size))
			if err == nil || strings.Contains(err.Error(), "access-secret") || requests != 1 {
				t.Fatalf("invalid response was not safely rejected: requests=%d error=%v", requests, err)
			}
		})
	}
}
