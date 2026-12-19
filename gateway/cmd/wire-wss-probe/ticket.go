package main

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
)

// An access credential lets the probe mint its ticket after the handshake, just as
// the browser does. A ticket supplied on stdin remains available for legacy tests.
func readProbeCredentials(input io.Reader) (ticket, accessToken string, err error) {
	path := strings.TrimSpace(os.Getenv("WIRE_PROBE_ACCESS_TOKEN_FILE"))
	if path == "" {
		ticket, err = readTicket(input)
		return ticket, "", err
	}
	file, err := os.Open(path)
	if err != nil {
		return "", "", errors.New("access credential file is unavailable")
	}
	defer file.Close()
	accessToken, err = readTicket(file)
	if err != nil {
		return "", "", errors.New("access credential file is invalid")
	}
	return "", accessToken, nil
}

func mintBoundTicket(client *http.Client, endpoint, origin, accessToken string, binding []byte) (string, error) {
	if _, err := validateEndpoint(endpoint); err != nil {
		return "", err
	}
	if len(binding) != sha256.Size {
		return "", errors.New("channel binding is invalid")
	}
	credential, err := readTicket(strings.NewReader(accessToken))
	if err != nil {
		return "", errors.New("access credential is invalid")
	}
	target, _ := url.Parse(endpoint)
	target.Scheme = "https"
	target.Path = "/api/auth/wire-ticket"
	digest := sha256.Sum256(binding)
	request, err := http.NewRequest(http.MethodPost, target.String(), nil)
	if err != nil {
		return "", errors.New("ticket request construction failed")
	}
	request.Header.Set("Authorization", "Bearer "+credential)
	request.Header.Set("Origin", origin)
	request.Header.Set("X-Gram-Wire-Channel-Binding", base64.RawURLEncoding.EncodeToString(digest[:]))
	if client == nil {
		client = http.DefaultClient
	}
	boundedClient := *client
	boundedClient.Timeout = probeTimeout
	boundedClient.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	response, err := boundedClient.Do(request)
	if err != nil {
		return "", errors.New("ticket request failed")
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return "", errors.New("ticket request was refused")
	}
	const maxResponse = 2 * maxTicketBytes
	body, err := io.ReadAll(io.LimitReader(response.Body, maxResponse+1))
	if err != nil || len(body) > maxResponse {
		return "", errors.New("ticket response is invalid")
	}
	var payload struct {
		Ticket string `json:"ticket"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return "", errors.New("ticket response is invalid")
	}
	ticket, err := readTicket(strings.NewReader(payload.Ticket))
	if err != nil {
		return "", errors.New("ticket response is invalid")
	}
	return ticket, nil
}
