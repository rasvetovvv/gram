import SwiftUI

@main
struct GRAMApp: App {
    @StateObject private var session = Session()

    init() {
        GramAssets.registerFonts()
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(session)
                .preferredColorScheme(.dark)
                .tint(Theme.accent)
                .font(.gram(16))
        }
    }
}

struct RootView: View {
    @EnvironmentObject private var session: Session

    var body: some View {
        ZStack {
            Theme.canvas.ignoresSafeArea()
            switch session.state {
            case .loading:
                ProgressView().tint(.white)
            case .signedOut:
                LoginView()
            case .signedIn:
                MainView()
            }
        }
        .task { await session.restore() }
    }
}
