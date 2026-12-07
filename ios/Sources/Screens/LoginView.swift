import SwiftUI

/// Sign in, as the Android app: e-mail or username and password, then the e-mail code when the
/// account asks for one.
struct LoginView: View {
    @EnvironmentObject private var session: Session
    @State private var identifier = ""
    @State private var password = ""
    @State private var code = ""
    @State private var busy = false
    @State private var problem: String?

    var body: some View {
        VStack(spacing: 18) {
            Spacer()
            Text("GRAM").font(.system(size: 40, weight: .heavy))
            if session.pendingChallenge == nil {
                Text("Войдите в свой аккаунт").foregroundStyle(Theme.muted)
                field("Почта или ник", text: $identifier).textContentType(.username).textInputAutocapitalization(.never)
                SecureField("Пароль", text: $password)
                    .textContentType(.password)
                    .padding(.horizontal, 18).frame(height: 54)
                    .background(Theme.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                action("Войти", enabled: !identifier.isEmpty && !password.isEmpty) {
                    try await session.signIn(identifier: identifier.trimmingCharacters(in: .whitespaces), password: password)
                }
            } else {
                Text("Мы отправили код на \(session.maskedEmail ?? "вашу почту")")
                    .foregroundStyle(Theme.muted).multilineTextAlignment(.center)
                field("Код из письма", text: $code).keyboardType(.numberPad).textContentType(.oneTimeCode)
                action("Подтвердить", enabled: code.count >= 4) { try await session.confirm(code: code) }
            }
            if let problem {
                Text(problem).font(.footnote).foregroundStyle(Theme.unread).multilineTextAlignment(.center)
            }
            Spacer()
            Text("Нет аккаунта? Зарегистрируйтесь на imlarp.xyz").font(.footnote).foregroundStyle(Theme.muted)
        }
        .padding(24)
    }

    private func field(_ title: String, text: Binding<String>) -> some View {
        TextField(title, text: text)
            .autocorrectionDisabled()
            .padding(.horizontal, 18).frame(height: 54)
            .background(Theme.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    private func action(_ title: String, enabled: Bool, run: @escaping () async throws -> Void) -> some View {
        Button {
            busy = true
            problem = nil
            Task {
                do { try await run() } catch { problem = error.localizedDescription }
                busy = false
            }
        } label: {
            Group { if busy { ProgressView().tint(.white) } else { Text(title).font(.headline) } }
                .frame(maxWidth: .infinity).frame(height: 54)
                .background(enabled ? Theme.accent : Theme.tile, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
        .buttonStyle(.plain)
        .disabled(!enabled || busy)
    }
}
