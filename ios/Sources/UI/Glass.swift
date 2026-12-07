import SwiftUI

/// Liquid Glass where the system has it (iOS 26, built with Xcode 26), a material elsewhere.
/// Used sparingly, as Telegram does on iOS: floating tab bar, round header buttons, the message
/// field, small controls over media.
struct GlassBackground<S: Shape>: ViewModifier {
    let shape: S
    var interactive = false

    func body(content: Content) -> some View {
        #if compiler(>=6.2)
        if #available(iOS 26.0, *) {
            if interactive {
                content.glassEffect(.regular.interactive(), in: shape)
            } else {
                content.glassEffect(.regular, in: shape)
            }
        } else {
            fallback(content)
        }
        #else
        fallback(content)
        #endif
    }

    private func fallback(_ content: Content) -> some View {
        content
            .background(.ultraThinMaterial, in: shape)
            .overlay(shape.stroke(Color.white.opacity(0.18), lineWidth: 0.5))
            .shadow(color: .black.opacity(0.35), radius: 12, y: 6)
    }
}

extension View {
    func glass<S: Shape>(_ shape: S, interactive: Bool = false) -> some View {
        modifier(GlassBackground(shape: shape, interactive: interactive))
    }

    func glassCircle(interactive: Bool = true) -> some View {
        glass(Circle(), interactive: interactive)
    }

    func glassCapsule(interactive: Bool = false) -> some View {
        glass(Capsule(), interactive: interactive)
    }
}

/// A round glass button for headers, like Telegram iOS.
struct GlassIconButton: View {
    let systemName: String
    var label: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: systemName)
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 44, height: 44)
                .glassCircle()
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}

/// The search field at the top of a list, as Android and Telegram iOS put it. The system
/// `.searchable` moves to the bottom toolbar on iOS 26, where it sat under our tab bar.
struct SearchField: View {
    @Binding var text: String
    var prompt = "Поиск"
    @FocusState private var focused: Bool

    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(Theme.muted)
            TextField(prompt, text: $text)
                .focused($focused)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .submitLabel(.search)
            if !text.isEmpty {
                Button { text = "" } label: {
                    Image(systemName: "xmark.circle.fill").foregroundStyle(Theme.muted)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Очистить")
            }
            if focused {
                Button("Отмена") { text = ""; focused = false }
                    .buttonStyle(.plain).foregroundStyle(Theme.accent)
            }
        }
        .font(.system(size: 16))
        .padding(.horizontal, 14).frame(height: 40)
        .background(Theme.surface, in: Capsule())
        .animation(.easeOut(duration: 0.2), value: focused)
    }
}

extension View {
    /// A list row with no background or separator, for headers made of our own controls.
    func plainRow() -> some View {
        listRowBackground(Color.clear)
            .listRowSeparator(.hidden)
            .listRowInsets(EdgeInsets(top: 4, leading: 12, bottom: 4, trailing: 12))
    }
}
