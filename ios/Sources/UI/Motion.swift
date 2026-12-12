import SwiftUI

/// Deliberately separate direct manipulation, short feedback and larger layout changes.
/// Reduced Motion keeps opacity feedback and skips translation and scale.
struct GramMotion {
    let reduced: Bool
    var feedback: Animation { reduced ? .easeOut(duration: 0.1) : .spring(response: 0.22, dampingFraction: 0.83) }
    var layout: Animation { reduced ? .easeOut(duration: 0.12) : .spring(response: 0.32, dampingFraction: 0.9) }
    var travel: Animation? { reduced ? nil : .spring(response: 0.38, dampingFraction: 0.93) }

    var inset: AnyTransition {
        reduced ? .opacity : .offset(y: 9).combined(with: .opacity)
    }

    var pop: AnyTransition {
        reduced ? .opacity : .scale(scale: 0.77).combined(with: .opacity)
    }

    func message(outgoing: Bool) -> AnyTransition {
        guard !reduced else { return .opacity }
        let start = AnyTransition.scale(scale: 0.94, anchor: outgoing ? .bottomTrailing : .bottomLeading)
            .combined(with: .offset(y: 8)).combined(with: .opacity)
        return .asymmetric(insertion: start, removal: .opacity)
    }
}

extension EnvironmentValues {
    var gramMotion: GramMotion { GramMotion(reduced: accessibilityReduceMotion) }
}

struct GramPress: ButtonStyle {
    @Environment(\.gramMotion) private var motion
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .opacity(configuration.isPressed ? 0.74 : 1)
            .scaleEffect(configuration.isPressed && !motion.reduced ? 0.95 : 1)
            .animation(motion.feedback, value: configuration.isPressed)
    }
}

extension View {
    @ViewBuilder func gramPhotoSource(_ id: String, in space: Namespace.ID?) -> some View {
        if #available(iOS 18, *), let space {
            matchedTransitionSource(id: id, in: space)
        } else { self }
    }

    @ViewBuilder func gramPhotoDestination(_ id: String, in space: Namespace.ID, reduced: Bool) -> some View {
        if #available(iOS 18, *), !reduced {
            navigationTransition(.zoom(sourceID: id, in: space))
        } else { self }
    }
}
