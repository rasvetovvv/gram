import SwiftUI

struct SettingItem: Identifiable {
    let title: String
    let subtitle: String
    let icon: String
    let value: String?
    var route: SettingsRoute? = nil
    var id: String { title }
}

/// «Настройки» as the Android app lays them out: the profile header with the cover gifts around
/// the avatar, «Мой профиль», then «Основное» and «Возможности».
struct SettingsView: View {
    @EnvironmentObject private var session: Session
    @State private var confirmSignOut = false

    private let general: [SettingItem] = [
        SettingItem(title: "Аккаунт", subtitle: "Имя, ник и «О себе»", icon: "person.circle", value: nil, route: .account),
        SettingItem(title: "Настройки чатов", subtitle: "Шрифт, размер и оформление диалогов", icon: "bubble.left", value: nil),
        SettingItem(title: "Конфиденциальность", subtitle: "Кто видит профиль и активность", icon: "key", value: nil, route: .privacy),
        SettingItem(title: "Telegram", subtitle: "Привязка аккаунта — по желанию", icon: "paperplane", value: nil),
        SettingItem(title: "Уведомления и звуки", subtitle: "Звуки, баннеры и события", icon: "speaker.wave.2", value: nil, route: .notifications),
        SettingItem(title: "Данные и память", subtitle: "Кэш медиа и место на устройстве", icon: "chart.pie", value: nil),
        SettingItem(title: "История активности", subtitle: "Входы, действия и события", icon: "clock.arrow.circlepath", value: nil),
        SettingItem(title: "Сохранённое", subtitle: "Закладки и важные публикации", icon: "folder", value: nil, route: .saved),
        SettingItem(title: "Устройства и безопасность", subtitle: "Сессии, вход и защита аккаунта", icon: "laptopcomputer", value: nil, route: .devices),
        SettingItem(title: "Оформление", subtitle: "Тема, цвета и внешний вид", icon: "lightbulb", value: nil),
        SettingItem(title: "Язык", subtitle: "", icon: "globe", value: "Русский")
    ]
    private let features: [SettingItem] = [
        SettingItem(title: "GRAM Premium", subtitle: "Больше возможностей и оформления", icon: "star", value: nil),
        SettingItem(title: "Звёзды", subtitle: "", icon: "star.circle", value: nil),
        SettingItem(title: "Подарки", subtitle: "Витрина и полученные подарки", icon: "gift", value: nil, route: .gifts),
        SettingItem(title: "Папки", subtitle: "Папки чатов", icon: "folder.badge.plus", value: nil),
        SettingItem(title: "Организации", subtitle: "Значок организации в профиле", icon: "building.2", value: nil)
    ]

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                header
                group { row("Мой профиль", "", "person", nil, destination: true) }
                groupTitle("Основное")
                group { ForEach(general) { row($0.title, $0.subtitle, $0.icon, $0.value, route: $0.route) } }
                groupTitle("Возможности")
                group { ForEach(features) { row($0.title, $0.subtitle, $0.icon, $0.value, route: $0.route) } }
                Button(role: .destructive) { confirmSignOut = true } label: {
                    Text("Выйти").frame(maxWidth: .infinity).frame(height: 50)
                        .background(Theme.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                }
                .padding(16)
                TabBarClearance()
            }
        }
        .background(Theme.canvas)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                GlassIconButton(systemName: "qrcode", label: "QR-код профиля") {}
            }
        }
        .navigationDestination(for: String.self) { ProfileView(username: $0) }
        .modifier(PostDestinations())
        .navigationDestination(for: SettingsRoute.self) { route in
            switch route {
            case .account: AccountEditView()
            case .privacy: PrivacyView()
            case .notifications: NotificationSettingsView()
            case .devices: DevicesView()
            case .saved: PostListView(title: "Сохранённое", source: "/api/feed/bookmarks")
            case .gifts: GiftsView(username: session.me?.username ?? "")
            }
        }
        .confirmationDialog("Выйти из аккаунта?", isPresented: $confirmSignOut) {
            Button("Выйти", role: .destructive) { Task { await session.signOut() } }
        }
    }

    private var header: some View {
        let me = session.me
        return VStack(spacing: 4) {
            ZStack {
                ForEach(Array((me?.coverGifts ?? []).prefix(6).enumerated()), id: \.offset) { index, gift in
                    GiftArt(gift: gift, size: 26).offset(coverOffset(index))
                }
                AvatarView(url: me?.avatarUrl, name: me?.name ?? "G", size: 104)
            }
            .frame(height: 124)
            HStack(spacing: 6) {
                Text(me?.name ?? "").font(.system(size: 22, weight: .bold))
                if let gift = me?.nameGift { GiftArt(gift: gift, size: 22) }
                if me?.verified == true { VerifiedMark(size: 18) }
            }
            Text(me?.presenceHidden == true ? "был(а) недавно" : "В сети").foregroundStyle(Theme.accent)
            Text("@\(me?.username ?? "")").foregroundStyle(Theme.muted)
        }
        .padding(.top, 8).padding(.bottom, 16)
    }

    private func coverOffset(_ index: Int) -> CGSize {
        let spots: [CGSize] = [.init(width: -80, height: -44), .init(width: 76, height: -48), .init(width: 104, height: 4),
                               .init(width: 72, height: 50), .init(width: -84, height: 48), .init(width: -108, height: 0)]
        return spots[index % spots.count]
    }

    private func groupTitle(_ text: String) -> some View {
        Text(text.uppercased()).font(.system(size: 13)).foregroundStyle(Theme.muted)
            .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 32).padding(.top, 22).padding(.bottom, 8)
    }

    private func group<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
        VStack(spacing: 0) { content() }
            .background(Theme.surface, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
            .padding(.horizontal, 16)
    }

    @ViewBuilder
    private func row(_ title: String, _ subtitle: String, _ icon: String, _ value: String?, destination: Bool = false, route: SettingsRoute? = nil) -> some View {
        let content = HStack(spacing: 14) {
            Image(systemName: icon).font(.system(size: 17)).frame(width: 38, height: 38).background(Theme.tile, in: Circle())
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.system(size: 16))
                if !subtitle.isEmpty { Text(subtitle).font(.system(size: 13.5)).foregroundStyle(Theme.muted).lineLimit(1) }
            }
            Spacer()
            if let value { Text(value).foregroundStyle(Theme.muted) }
            Image(systemName: "chevron.right").font(.system(size: 13, weight: .semibold)).foregroundStyle(.white.opacity(0.32))
        }
        .padding(.horizontal, 14).frame(minHeight: 60)
        .contentShape(Rectangle())
        if destination, let me = session.me {
            NavigationLink(value: me.username) { content }.buttonStyle(.plain)
        } else if let route {
            NavigationLink(value: route) { content }.buttonStyle(.plain)
        } else {
            content
        }
    }
}

/// A profile: cover, avatar, name with the verified line, actions in glass, about, gifts.
struct ProfileView: View {
    let username: String
    @EnvironmentObject private var session: Session
    @State private var user: User?
    @State private var problem: String?
    @State private var openedChat: Chat?
    @State private var posts: [Post] = []
    @State private var collection: [GiftSummary] = []

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                LinearGradient(colors: [Color(hex: 0x4b2c9a), Theme.canvas], startPoint: .top, endPoint: .bottom)
                    .frame(height: 200)
                VStack(spacing: 6) {
                    AvatarView(url: user?.avatarUrl, name: user?.name ?? username, size: 104)
                        .overlay(Circle().stroke(Theme.canvas, lineWidth: 4))
                    NameLine(user: user, font: .system(size: 24, weight: .bold))
                    Text("@\(username)").foregroundStyle(Theme.muted)
                    if user?.verified == true {
                        Text("Аккаунт подтверждён представителями GRAM как официальный.")
                            .font(.footnote).foregroundStyle(Theme.muted).multilineTextAlignment(.center).padding(.horizontal, 24)
                    }
                }
                .offset(y: -56).padding(.bottom, -56)
                if let problem { Text(problem).foregroundStyle(Theme.unread).padding() }
                if user?.id != session.me?.id {
                    HStack(spacing: 8) {
                        action("Написать", "bubble.left") { await openChat() }
                        action(user?.isFollowing == true ? "Отписаться" : "Подписаться", "person.badge.plus") { await toggleFollow() }
                    }
                    .padding(16)
                }
                if let user {
                    HStack(spacing: 0) {
                        stat(user.postsCount, "публикаций")
                        stat(user.followersCount, "подписчиков")
                        stat(user.followingCount, "подписок")
                    }
                    .padding(.vertical, 12)
                    .background(Theme.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                    .padding(.horizontal, 16).padding(.bottom, 10)
                }
                if let link = user?.websiteUrl, !link.isEmpty, let url = URL(string: link.hasPrefix("http") ? link : "https://\(link)") {
                    Link(destination: url) {
                        Label(link, systemImage: "link").font(.system(size: 15, weight: .semibold)).lineLimit(1)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(16).background(Theme.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                    }
                    .padding(.horizontal, 16).padding(.bottom, 10)
                }
                if let bio = user?.bio, !bio.isEmpty {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(bio)
                        Text("О себе").font(.footnote).foregroundStyle(Theme.muted)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(16).background(Theme.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                    .padding(.horizontal, 16)
                }
                let gifts = collection.isEmpty ? [user?.featuredGift].compactMap { $0 } + (user?.coverGifts ?? []) : Array(collection.prefix(9))
                if !gifts.isEmpty {
                    HStack {
                        Text("Подарки")
                        Spacer()
                        NavigationLink { GiftsView(username: username) } label: { Text("Все").foregroundStyle(Theme.accent) }
                    }
                    .font(.footnote).foregroundStyle(Theme.muted).padding(.horizontal, 32).padding(.top, 18)
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 3), spacing: 8) {
                        ForEach(gifts) { gift in GiftTile(gift: gift) }
                    }
                    .padding(.horizontal, 16)
                }
                if !posts.isEmpty {
                    Text("Публикации").font(.footnote).foregroundStyle(Theme.muted).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 32).padding(.top, 18)
                    LazyVStack(spacing: 0) {
                        ForEach(posts) { post in
                            PostView(post: post) { removed in posts.removeAll { $0.id == removed.id } }
                        }
                    }
                }
                TabBarClearance()
            }
        }
        .background(Theme.canvas)
        .ignoresSafeArea(edges: .top)
        .navigationDestination(item: $openedChat) { ChatView(chat: $0) }
        .task { await load() }
    }

    private func action(_ title: String, _ icon: String, run: @escaping () async -> Void) -> some View {
        Button { Task { await run() } } label: {
            VStack(spacing: 3) {
                Image(systemName: icon).font(.system(size: 18))
                Text(title).font(.system(size: 12, weight: .semibold))
            }
            .frame(maxWidth: .infinity).frame(height: 54)
            .glass(RoundedRectangle(cornerRadius: 16, style: .continuous), interactive: true)
        }
        .buttonStyle(.plain)
    }

    private func load() async {
        do { user = try await API.shared.get("/api/users/\(username)", as: User.self) }
        catch { problem = error.localizedDescription }
        posts = (try? await API.shared.get("/api/feed?author=\(username)&limit=30", as: [Post].self)) ?? posts
        collection = (try? await API.shared.get("/api/gifts?owner=\(username)", as: [GiftSummary].self)) ?? collection
    }

    private func stat(_ value: Int?, _ title: String) -> some View {
        VStack(spacing: 2) {
            Text("\(value ?? 0)").font(.system(size: 18, weight: .bold))
            Text(title).font(.system(size: 12)).foregroundStyle(Theme.muted)
        }
        .frame(maxWidth: .infinity)
    }

    private func openChat() async {
        do { openedChat = try await API.shared.post("/api/chats/direct/\(username)", as: Chat.self) }
        catch { problem = error.localizedDescription }
    }

    private func toggleFollow() async {
        do {
            if user?.isFollowing == true { try await API.shared.delete("/api/users/\(username)/follow") }
            else { _ = try await API.shared.post("/api/users/\(username)/follow", as: Ignored.self) }
            await load()
        } catch { problem = error.localizedDescription }
    }
}

/// A gift on a profile: a collectible on its model's backdrop with its number, others on a tile.
struct GiftTile: View {
    let gift: GiftSummary
    var body: some View {
        ZStack(alignment: .topTrailing) {
            Group {
                if gift.upgraded == true, let center = Color(css: gift.accent) {
                    RadialGradient(colors: [center, Color(css: gift.backdropEdge) ?? center.opacity(0.6)], center: .center, startRadius: 2, endRadius: 80)
                } else {
                    Theme.surface
                }
            }
            GiftArt(gift: gift, size: 56).frame(maxWidth: .infinity, maxHeight: .infinity)
            if gift.upgraded == true, let serial = gift.serialNumber {
                Text("#\(serial)").font(.system(size: 9.5, weight: .bold)).foregroundStyle(.black)
                    .frame(width: 92).padding(.vertical, 2).background(.white.opacity(0.92))
                    .rotationEffect(.degrees(45)).offset(x: 24, y: 14)
            }
        }
        .aspectRatio(1, contentMode: .fit)
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }
}
