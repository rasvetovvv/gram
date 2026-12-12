import Foundation
import SwiftUI

/// Who is signed in. The session itself lives in the API's cookies (HTTPCookieStorage keeps
/// them between launches); this only mirrors the account for the UI.
@MainActor
final class Session: ObservableObject {
    enum State: Equatable { case loading, signedOut, signedIn }

    @Published var state: State = .loading
    @Published var me: User?
    @Published var pendingChallenge: String?
    @Published var maskedEmail: String?
    /// Badges on the tab bar, as Android shows them: unread chats and unread notifications.
    @Published var unreadChats = 0
    @Published var unreadAlerts = 0

    func restore() async {
        do {
            me = try await API.shared.get("/api/auth/me", as: User.self)
            state = .signedIn
        } catch {
            state = .signedOut
        }
    }

    func signIn(identifier: String, password: String) async throws {
        let start = try await API.shared.post("/api/auth/login", LoginInput(identifier: identifier, password: password), as: AuthStart.self)
        if let user = start.user {
            me = user
            state = .signedIn
        } else if let challenge = start.challengeId {
            pendingChallenge = challenge
            maskedEmail = start.maskedEmail
        } else {
            throw API.Failure(status: 0, message: "Не удалось войти")
        }
    }

    func confirm(code: String) async throws {
        guard let challenge = pendingChallenge else { return }
        let start = try await API.shared.post("/api/auth/email/verify", EmailCodeInput(challengeId: challenge, code: code), as: AuthStart.self)
        guard let user = start.user else { throw API.Failure(status: 0, message: "Код не подошёл") }
        pendingChallenge = nil
        me = user
        state = .signedIn
    }

    func signOut() async {
        _ = try? await API.shared.post("/api/auth/logout", as: Ignored.self)
        API.shared.clearCookies()
        await PhotoStore.shared.clear()
        me = nil
        state = .signedOut
    }
}
