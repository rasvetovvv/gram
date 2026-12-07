import SwiftUI

/// The Android app's six sections in a floating glass capsule, Telegram iOS style. A custom bar
/// because the system tab bar on iPhone shows five tabs and folds the rest into "More".
enum AppSection: String, CaseIterable, Identifiable {
    case home, explore, alerts, chats, contacts, settings
    var id: String { rawValue }

    var title: String {
        switch self {
        case .home: "Главная"
        case .explore: "Обзор"
        case .alerts: "Уведы"
        case .chats: "Чаты"
        case .contacts: "Контакты"
        case .settings: "Настройки"
        }
    }

    var icon: String {
        switch self {
        case .home: "house"
        case .explore: "safari"
        case .alerts: "bell"
        case .chats: "bubble.left.and.bubble.right"
        case .contacts: "person.crop.circle"
        case .settings: "gearshape"
        }
    }
}

struct MainView: View {
    @EnvironmentObject private var session: Session
    @State private var section: AppSection = .chats
    @State private var tabBarHidden = false
    @Namespace private var drop

    var body: some View {
        ZStack(alignment: .bottom) {
            Group {
                switch section {
                case .home: NavigationStack { FeedView() }
                case .explore: NavigationStack { ExploreView() }
                case .alerts: NavigationStack { NotificationsView() }
                case .chats: NavigationStack { ChatsView(tabBarHidden: $tabBarHidden) }
                case .contacts: NavigationStack { ContactsView() }
                case .settings: NavigationStack { SettingsView() }
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            if !tabBarHidden {
                tabBar.transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .animation(.spring(response: 0.35, dampingFraction: 0.85), value: tabBarHidden)
    }

    private var tabBar: some View {
        HStack(spacing: 0) {
            ForEach(AppSection.allCases) { item in
                Button {
                    withAnimation(.spring(response: 0.42, dampingFraction: 0.72)) { section = item }
                } label: {
                    VStack(spacing: 2) {
                        if item == .settings {
                            AvatarView(url: session.me?.avatarUrl, name: session.me?.name ?? "G", size: 26)
                                .overlay(Circle().stroke(section == item ? Theme.accent : .clear, lineWidth: 2))
                        } else {
                            Image(systemName: section == item ? item.icon + ".fill" : item.icon)
                                .font(.system(size: 20, weight: .medium))
                                .frame(height: 26)
                        }
                        Text(item.title).font(.system(size: 10, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.8)
                    }
                    .foregroundStyle(section == item ? Theme.accent : Theme.muted)
                    .frame(maxWidth: .infinity).frame(height: 54)
                    .background {
                        if section == item {
                            Capsule().fill(Color.white.opacity(0.11))
                                .matchedGeometryEffect(id: "drop", in: drop)
                        }
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(item.title)
                .accessibilityAddTraits(section == item ? .isSelected : [])
            }
        }
        .padding(4)
        .glassCapsule()
        .padding(.horizontal, 10)
        .padding(.bottom, 6)
    }
}

/// Bottom space so the last row is not hidden under the floating tab bar.
struct TabBarClearance: View {
    var body: some View { Color.clear.frame(height: 84) }
}
