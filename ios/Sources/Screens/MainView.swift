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

extension Notification.Name {
    static let gramChannelClosed = Notification.Name("gram.channel.closed")
    static let gramEnterChat = Notification.Name("gram.chat.enter")
}

struct MainView: View {
    @EnvironmentObject private var session: Session
    /// The page the pager shows; tapping a tab or swiping left and right changes it, as in Android.
    @State private var page: AppSection? = Demo.initialSection
    /// Each section keeps its own stack. A screen pushed inside one hides the tab bar and stops the
    /// pager, so the back swipe and horizontal gestures inside the screen are not stolen.
    @State private var paths: [AppSection: NavigationPath] = Demo.initialPaths
    @Environment(\.gramMotion) private var motion
    @Namespace private var drop

    private var section: AppSection { page ?? .chats }
    private var nested: Bool { !(paths[section]?.isEmpty ?? true) }

    var body: some View {
        ZStack(alignment: .bottom) {
            ScrollViewReader { proxy in
                ScrollView(.horizontal) {
                    HStack(spacing: 0) {
                        ForEach(AppSection.allCases) { item in
                            NavigationStack(path: path(item)) {
                                screen(item)
                                    .navigationDestination(for: GramLink.self) { link in
                                        destination(link)
                                    }
                                    .navigationDestination(for: ChannelAddress.self) { address in
                                        ChannelPreview(address: address) { enter($0) }
                                    }
                            }
                                // Only the outer pager locks when a detail screen is open.
                                .environment(\.isScrollEnabled, true)
                                .containerRelativeFrame(.horizontal)
                                .id(item)
                        }
                    }
                    .scrollTargetLayout()
                }
                .scrollTargetBehavior(.paging)
                .scrollPosition(id: $page)
                .scrollIndicators(.hidden)
                .scrollDisabled(nested)
                .onAppear { proxy.scrollTo(section) }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            if !nested {
                tabBar.transition(motion.inset)
            }
        }
        .environment(\.openURL, OpenURLAction { url in route(url) })
        .animation(motion.layout, value: nested)
        .onReceive(NotificationCenter.default.publisher(for: .gramChannelClosed)) { _ in
            paths[section] = NavigationPath()
        }
        .onReceive(NotificationCenter.default.publisher(for: .gramEnterChat)) { event in
            if let chat = event.object as? Chat { enter(chat) }
        }
        .onReceive(NotificationCenter.default.publisher(for: .gramOpenSection)) { note in
            if let target = note.object as? AppSection { select(target) }
        }
    }

    @ViewBuilder
    private func screen(_ item: AppSection) -> some View {
        switch item {
        case .home: FeedView()
        case .explore: ExploreView()
        case .alerts: NotificationsView()
        case .chats: ChatsView(path: path(.chats))
        case .contacts: ContactsView()
        case .settings: SettingsView()
        }
    }

    private func route(_ url: URL) -> OpenURLAction.Result {
        guard let link = GramLink(url) else { return .systemAction }
        switch link.kind {
        case .external, .organization, .release: return .systemAction
        case .channel: paths[section, default: NavigationPath()].append(ChannelAddress.handle(link.key))
        case .invite: paths[section, default: NavigationPath()].append(ChannelAddress.invitation(link.key))
        case .archive:
            paths[.chats] = NavigationPath([ChatsRoute.archive])
            page = .chats
        case .page:
            guard url.query == nil && url.fragment == nil else { return .systemAction }
            let tabs: [String: AppSection] = ["":.home, "discover":.explore, "notifications":.alerts,
                                               "contacts":.contacts, "settings":.settings, "chats":.chats]
            if let target = tabs[link.key] {
                paths[target] = NavigationPath()
                page = target
            } else if ["appearance","saved","premium","stars","gifts","communities","market"].contains(link.key) {
                paths[section, default: NavigationPath()].append(link)
            } else { return .systemAction }
        default: paths[section, default: NavigationPath()].append(link)
        }
        return .handled
    }

    @ViewBuilder private func destination(_ link: GramLink) -> some View {
        switch link.kind {
        case .profile: ProfileView(username: link.key)
        case .community: CommunityPage(slug: link.key)
        case .auction: AuctionDetail(key: link.key)
        case .tag:
            PostListView(title: "#" + link.key, source: "/api/feed?hashtag=" + (link.key.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? link.key))
        case .page:
            switch link.key {
            case "communities": CommunityDirectory()
            case "market": GiftMarketView()
            case "appearance": AppearanceView()
            case "saved": PostListView(title: "Сохранённое", source: "/api/feed/bookmarks")
            case "premium": PremiumView()
            case "stars": StarsView()
            default: GiftShopView()
            }
        default: LinkedResource(link: link)
        }
    }

    private func enter(_ chat: Chat) {
        paths[.chats] = NavigationPath([chat])
        page = .chats
    }

    private func path(_ item: AppSection) -> Binding<NavigationPath> {
        Binding(get: { paths[item] ?? NavigationPath() }, set: { paths[item] = $0 })
    }

    @ViewBuilder
    private func badge(for item: AppSection) -> some View {
        let count = item == .chats ? session.unreadChats : item == .alerts ? session.unreadAlerts : 0
        if count > 0 {
            Text(count > 99 ? "99+" : "\(count)")
                .font(.gram(10, .bold)).foregroundStyle(.white)
                .padding(.horizontal, 4).frame(minWidth: 16, minHeight: 16)
                .background(Theme.unread, in: Capsule())
                .offset(x: 10, y: -4)
                .contentTransition(motion.reduced ? .opacity : .numericText(value: Double(count)))
                .animation(motion.feedback, value: count)
                .transition(motion.pop)
        }
    }

    private func select(_ item: AppSection) {
        if item == section {
            // A second tap on the current tab goes back to its first screen, as in Android.
            paths[item] = NavigationPath()
            return
        }
        withAnimation(motion.travel) { page = item }
    }

    private var tabBar: some View {
        HStack(spacing: 0) {
            ForEach(AppSection.allCases) { item in
                Button {
                    select(item)
                } label: {
                    VStack(spacing: 2) {
                        if item == .settings {
                            AvatarView(url: session.me?.avatarUrl, name: session.me?.name ?? "G", size: 26)
                                .overlay(Circle().stroke(section == item ? Theme.accent : .clear, lineWidth: 2))
                        } else {
                            Image(systemName: section == item ? item.icon + ".fill" : item.icon)
                                .font(.gram(20, .medium))
                                .frame(height: 26)
                                .contentTransition(motion.reduced ? .opacity : .symbolEffect(.replace))
                                .overlay(alignment: .topTrailing) { badge(for: item) }
                        }
                        Text(item.title).font(.gram(10, .semibold)).lineLimit(1).minimumScaleFactor(0.8)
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
                .buttonStyle(GramPress())
                .accessibilityLabel(item.title)
                .accessibilityAddTraits(section == item ? .isSelected : [])
            }
        }
        .padding(4)
        .glassCapsule()
        .padding(.horizontal, 10)
        .padding(.bottom, 6)
        .animation(motion.layout, value: page)
    }
}

/// Bottom space so the last row is not hidden under the floating tab bar.
struct TabBarClearance: View {
    var body: some View { Color.clear.frame(height: 84) }
}

extension Notification.Name {
    /// Asks the main screen to switch to a section (object: AppSection).
    static let gramOpenSection = Notification.Name("gramOpenSection")
}
