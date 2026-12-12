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

/// A reply gesture shares the touch stream with the vertical message list. Lock the
/// direction from the initial movement so a diagonal scroll never becomes a reply.
struct ReplyDrag: ViewModifier {
    let enabled: Bool
    let reply: () -> Void
    @Environment(\.gramMotion) private var motion
    @Environment(\.layoutDirection) private var direction
    // GestureState can already be reset when onEnded runs. Keep the locked
    // direction until the release is evaluated, including a late reversal.
    @State private var gesture = ReplyPull()
    @GestureState private var dragging = false
    private var sign: CGFloat { direction == .rightToLeft ? 1 : -1 }

    func body(content: Content) -> some View {
        let amount = gesture.displacement
        let ratio = min(1, amount / ReplyPull.threshold)
        content
            .contentShape(Rectangle())
            .offset(x: sign * (motion.reduced ? 0 : amount))
            .overlay(alignment: .trailing) {
                Image(systemName: "arrowshape.turn.up.left.fill")
                    .font(.gram(16, .semibold)).foregroundStyle(.white)
                    .frame(width: 34, height: 34)
                    .background(gesture.ready ? Theme.accent : Color.black.opacity(0.35), in: Circle())
                    .scaleEffect(motion.reduced ? 1 : 0.6 + 0.4 * ratio)
                    .opacity(Double(ratio)).padding(.trailing, 10)
                    .animation(motion.feedback, value: gesture.ready)
                    .allowsHitTesting(false).accessibilityHidden(true)
            }
            .animation(gesture.started ? nil : motion.layout, value: gesture.started)
            .sensoryFeedback(.impact(weight: .light), trigger: gesture.ready) { before, now in !before && now }
            .simultaneousGesture(
                DragGesture(minimumDistance: 14, coordinateSpace: .global)
                    .updating($dragging) { _, active, transaction in
                        transaction.animation = nil
                        active = true
                    }
                    .onChanged { value in
                        gesture.track(dx: sign * value.translation.width, dy: value.translation.height)
                    }
                    .onEnded { value in
                        let accepted = gesture.finish(dx: sign * value.translation.width, dy: value.translation.height)
                        if enabled && accepted { reply() }
                    },
                including: enabled ? .all : .subviews
            )
            .onChange(of: dragging) { _, active in
                // A cancelled drag does not send onEnded.
                if !active && gesture.started { gesture = ReplyPull() }
            }
    }
}
