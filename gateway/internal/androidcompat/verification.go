package androidcompat

import (
	"net/http"
	"strings"
)

// The native verification request (/api/social/verification): a selfie video, the badge asked
// for and consent, sent as multipart. GRAM takes the same form at
// /api/users/me/verification-request (api/app/native_verification.py); administrators decide on
// the website. The app's screen reads the status and shows "under review" for PENDING.
func nativeVerificationRequest(state Object) Object {
	request := object(state["request"])
	if len(request) == 0 {
		return Object{"request": nil}
	}
	return Object{"request": Object{"status": strings.ToUpper(text(request["status"]))}}
}

func (s *Server) verificationRoute(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		res, ok := s.call(w, r, http.MethodGet, "/api/users/me/verification-request", nil)
		if ok {
			s.wrap(w, http.StatusOK, nativeVerificationRequest(object(res.data)))
		}
	case http.MethodPost:
		data, ok := s.forwardMultipart(w, r, "/api/users/me/verification-request")
		if ok {
			s.wrap(w, http.StatusOK, nativeVerificationRequest(data))
		}
	default:
		s.fail(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Метод не поддерживается")
	}
}
