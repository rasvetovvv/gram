import SwiftUI
import AVKit
import CoreImage.CIFilterBuiltins
import UIKit

/// The website's profile tabs (components/profile/profile-view.tsx), in its order.
enum ProfileTab: String, CaseIterable, Identifiable {
    case wall, posts, stories, replies, media, gifts
    var id: String { rawValue }
    var title: String {
        switch self {
        case .wall: "Стена"
        case .posts: "Публикации"
        case .stories: "Истории"
        case .replies: "Ответы"
        case .media: "Медиа"
        case .gifts: "Подарки"
        }
    }
}

struct FollowState: Decodable {
    var isFollowing: Bool?
    var requested: Bool?
}

struct ShowcaseInput: Encodable {
    var featuredGiftId: String?
    var nameGiftId: String?
}

/// A profile as the website lays it out: the card (cover, avatar with its ring, the styled name,
/// level, presence, counts, status) in its frame, the visitor's tiles and «Читать», the details,
/// badges and links, then the tabs — Wall, Posts, Stories, Replies, Media, Gifts.
struct ProfileView: View {
    let username: String
    @EnvironmentObject private var session: Session
    @State private var user: User?
    @State private var problem: String?
    @State private var openedChat: Chat?
    @State private var picked: ProfileTab?
    @State private var posts: [Post] = []
    @State private var wall: [Post] = []
    @State private var stories: [ProfileStory] = []
    @State private var replies: [ProfileReply] = []
    @State private var gifts: [GiftSummary] = []
    @State private var connections: String?
    @State private var showingQR = false
    @State private var openedGift: GiftSummary?
    @State private var openedStory: ProfileStory?
    @State private var openedBadge: Badge?
    @State private var writingOnWall = false
    @State private var player: AVPlayer?
    @State private var playing = false
    @State private var authorMuted: Bool?
    @State private var changingMute = false
    @State private var communityAlias: GramLink?
    @Environment(\.gramMotion) private var motion
    @Namespace private var profileSelection

    private var isMe: Bool { user?.isMe == true || (user != nil && user?.id == session.me?.id) }
    private var theme: ProfileTheme { Looks.theme(user?.profileColor) }
    private var accent: Color { theme.isDefault ? Theme.accent : theme.accent }
    private var tabs: [ProfileTab] { ProfileTab.allCases.filter { $0 != .wall || user?.wallEnabled != false } }
    private var tab: ProfileTab { picked ?? (user?.wallEnabled != false ? .wall : .posts) }
    private var contentOpen: Bool { user?.canViewContent != false }
    private var centered: Bool { ["card", "centered", "telegram"].contains(user?.profileLayout ?? "classic") }

    var body: some View {
        if let communityAlias { CommunityPage(slug: communityAlias.key) }
        else { profileBody }
    }

    private var profileBody: some View {
        ScrollView {
            LazyVStack(spacing: 0, pinnedViews: [.sectionHeaders]) {
                if let user {
                    card(user)
                    details(user)
                    if contentOpen {
                        Section { tabContent } header: { tabStrip }
                    } else {
                        closedPanel
                    }
                } else if let problem {
                    VStack(spacing: 10) {
                        Image(systemName: "person.crop.circle.badge.exclamationmark").font(.gram(40)).foregroundStyle(Theme.muted)
                        Text(problem).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
                        Button("Повторить") { Task { await load() } }
                    }
                    .padding(40)
                } else {
                    ProgressView().padding(60)
                }
                TabBarClearance()
            }
        }
        .background(background)
        .navigationTitle(user?.name ?? "")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                GlassIconButton(systemName: "qrcode", label: "QR-код профиля") { showingQR = true }
            }
        }
        .navigationDestination(item: $openedChat) { ChatView(chat: $0) }
        .sheet(item: Binding(get: { connections.map(ConnectionsRoute.init) }, set: { connections = $0?.kind })) { route in
            ConnectionsView(username: username, initial: route.kind).environmentObject(session)
        }
        .sheet(isPresented: $showingQR) {
            ProfileQRView(user: user).presentationDetents([.medium, .large]).preferredColorScheme(.dark)
        }
        .sheet(item: $openedGift) { gift in
            GiftSheet(gift: gift, owner: isMe) { Task { await load() } }
                .environmentObject(session)
                .presentationDetents([.medium]).preferredColorScheme(.dark)
        }
        .sheet(item: $openedBadge) { badge in
            BadgeSheet(badge: badge).presentationDetents([.medium]).preferredColorScheme(.dark)
        }
        .fullScreenCover(item: $openedStory) { story in
            StoryViewer(story: story, mine: isMe) { removed in stories.removeAll { $0.id == removed.id } }
        }
        .sheet(isPresented: $writingOnWall) {
            ComposeView(wallUsername: username) { post in wall.insert(post, at: 0) }
                .environmentObject(session)
        }
        .refreshable { await load() }
        .task { await load() }
        .onDisappear { player?.pause(); playing = false }
        .onReceive(NotificationCenter.default.publisher(for: .gramNotificationMute)) { event in
            if event.object as? String == user?.username && !isMe {
                Task { authorMuted = try? await API.shared.get("/api/users/\(username)/notification-mute", as: AuthorMute.self).muted }
            }
        }
        .onReceive(NotificationCenter.default.publisher(for: PostChange.notification)) { event in
            guard let change = event.object as? PostChange else { return }
            let pinned = posts.first(where: { $0.isPinned == true && $0.repostedBy == nil })?.id
            change.apply(to: &posts, in: .profile)
            change.apply(to: &wall, in: .other)
            if case let .updated(item) = change, pinned == item.id && item.isPinned == false {
                Task { await load() }
            }
        }
    }

    private var background: some View {
        ZStack(alignment: .top) {
            Theme.canvas
            if user?.profileTint == "strip" || user?.profileTint == "card" {
                LinearGradient(colors: [accent.opacity(0.35), .clear], startPoint: .top, endPoint: .bottom).frame(height: 420)
            }
        }
        .ignoresSafeArea()
    }

    // MARK: Card

    private func card(_ user: User) -> some View {
        VStack(alignment: centered ? .center : .leading, spacing: 0) {
            cover(user)
            VStack(alignment: centered ? .center : .leading, spacing: 6) {
                HStack(alignment: .bottom) {
                    if centered { Spacer(minLength: 0) }
                    RingedAvatar(url: user.avatarUrl, name: user.name, size: 104, ring: user.avatarRing, color: user.profileColor, online: user.isOnline == true)
                        .background(Circle().fill(Theme.canvas).padding(-3))
                    Spacer()
                }
                .padding(.top, -56)
                .padding(.bottom, user.avatarRing == "laurel" ? 12 : 4)
                nameRow(user)
                if let role = user.roleTitle, !role.isEmpty {
                    Text(role).font(.gram(14, .semibold)).foregroundStyle(Theme.muted)
                }
                HStack(spacing: 8) {
                    if let level = user.ratingLevel, level > 0 { LevelShield(level: level, color: user.levelColor) }
                    Text(presence(user)).font(.gram(14, user.isOnline == true ? .medium : .regular))
                        .foregroundStyle(user.isOnline == true ? (theme.isDefault ? Theme.online : accent) : Theme.muted)
                    if let streak = user.streakDays, streak > 0 {
                        Label("\(streak)", systemImage: "flame.fill").font(.gram(13, .bold))
                            .foregroundStyle(Color(hex: 0xff9430))
                    }
                }
                HStack(spacing: 6) {
                    Button { connections = "followers" } label: {
                        Text("**\(user.followersCount ?? 0)** подписчиков")
                    }
                    Text("·").foregroundStyle(Theme.muted)
                    Button { connections = "following" } label: {
                        Text("**\(user.followingCount ?? 0)** подписок")
                    }
                }
                .font(.gram(14)).buttonStyle(.plain).lineLimit(1).minimumScaleFactor(0.78)
                if let status = statusLine(user) {
                    Text(status).font(.gram(13)).foregroundStyle(Theme.muted)
                        .padding(.horizontal, 10).padding(.vertical, 4)
                        .background(Theme.tile, in: Capsule())
                }
                if isMe { ownerButtons.padding(.top, 8) }
            }
            .padding(.horizontal, 16).padding(.bottom, 16)
        }
        .background(user.profileTint == "card" ? AnyShapeStyle(accent.opacity(0.12)) : AnyShapeStyle(Theme.surface))
        .modifier(CardFrame(slug: user.cardFrame))
        .padding(.horizontal, 10).padding(.top, 6)
    }

    private func cover(_ user: User) -> some View {
        ZStack {
            if let link = API.shared.media(user.coverUrl) {
                AsyncImage(url: link) { phase in
                    if let image = phase.image { image.resizable().scaledToFill() } else { defaultCover }
                }
            } else {
                defaultCover
            }
            CardPattern(slug: user.cardPattern)
            AmbientEffect(kind: user.profileEffect)
                .mask(LinearGradient(colors: [.black, .black, .clear], startPoint: .top, endPoint: .bottom))
                .allowsHitTesting(false)
            if user.profileTint == "strip" {
                LinearGradient(colors: [accent.opacity(0.55), .clear], startPoint: .top, endPoint: .bottom)
            }
            let header = Array((user.coverGifts ?? []).prefix(4))
            if !header.isEmpty {
                // Keep the frame's crest clear and leave the bottom edge for the avatar.
                HStack(spacing: 6) {
                    ForEach(header) { gift in
                        Button { openedGift = gift } label: {
                            GiftArt(gift: gift, size: 49, bare: true)
                                .shadow(color: .black.opacity(0.25), radius: 5, y: 4)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
                .padding(.top, 32).padding(.horizontal, 18)
            }
        }
        .frame(height: 172)
        .frame(maxWidth: .infinity)
        .clipped()
    }

    private var defaultCover: some View {
        ZStack {
            Color(hex: 0x0d0d11)
            RadialGradient(colors: [(theme.isDefault ? Color(hex: 0x1f3a63) : theme.to).opacity(0.9), .clear], center: UnitPoint(x: 0.72, y: 0.18), startRadius: 0, endRadius: 200)
            RadialGradient(colors: [(theme.isDefault ? Color(hex: 0x17384d) : theme.from).opacity(0.7), .clear], center: UnitPoint(x: 0.22, y: 1.1), startRadius: 0, endRadius: 220)
        }
    }

    private func nameRow(_ user: User) -> some View {
        let plate = user.namePlate ?? "none"
        let name = StyledName(text: user.name, color: user.profileColor, font: user.nameFont, effect: user.nameEffect, size: 26, weight: .heavy)
            .shadow(color: plate == "engraved" ? .white.opacity(0.25) : .clear, radius: 0, y: 1)
        let marks = HStack(spacing: 5) {
            if user.isAdmin == true { AdminMark(size: 20) }
            if user.verified { VerifiedMark(size: 20) }
            NameMarks(marks: user.nameMarks, size: 20)
            if user.isPremium == true { PremiumMark(size: 20, color: user.profileColor) }
            if let gift = user.nameGift ?? user.featuredGift {
                Button { openedGift = gift } label: { GiftArt(gift: gift, size: 26, bare: true) }.buttonStyle(.plain)
            }
        }
        return ViewThatFits(in: .horizontal) {
            HStack(spacing: 6) { name; marks }.fixedSize(horizontal: true, vertical: false)
            VStack(alignment: centered ? .center : .leading, spacing: 5) {
                name.minimumScaleFactor(0.7)
                marks
            }
        }
        .padding(.horizontal, plate == "plate" ? 12 : 0).padding(.vertical, plate == "plate" ? 4 : 0)
        .background {
            if plate == "plate" { Capsule().fill(accent.opacity(0.18)) }
        }
        .overlay(alignment: .bottom) {
            if plate == "line" {
                Capsule().fill(LinearGradient(colors: [theme.from, theme.to], startPoint: .leading, endPoint: .trailing))
                    .frame(height: 3).offset(y: 5)
            }
        }
        .padding(.top, 8)
    }

    private var ownerButtons: some View {
        HStack(spacing: 8) {
            NavigationLink { ProfileEditView() } label: {
                Label("Изменить", systemImage: "pencil").font(.gram(15, .bold)).lineLimit(1)
                    .frame(maxWidth: .infinity).frame(height: 44)
                    .foregroundStyle(.black).background(.white, in: Capsule())
            }
            NavigationLink { AppearanceView() } label: {
                Label("Оформление", systemImage: "paintpalette").font(.gram(15, .semibold)).lineLimit(1)
                    .frame(maxWidth: .infinity).frame(height: 44)
                    .background(Theme.tile, in: Capsule())
            }
        }
        .buttonStyle(.plain)
        .minimumScaleFactor(0.82)
        .padding(.bottom, 4)
    }

    // MARK: Details

    @ViewBuilder
    private func details(_ user: User) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            if !isMe && user.blockedMe != true {
                HStack(spacing: 8) {
                    tile("Чат", "bubble.left.fill") { await openChat() }
                    tile("QR-код", "qrcode") { showingQR = true }
                    NavigationLink { GiftShopView(recipient: user.username) } label: { tileLabel("Подарок", "gift.fill") }
                        .buttonStyle(.plain)
                    Menu {
                        ShareLink(item: API.shared.url("/u/\(user.username)")) { Label("Поделиться", systemImage: "square.and.arrow.up") }
                        Button { UIPasteboard.general.string = API.shared.url("/u/\(user.username)").absoluteString } label: {
                            Label("Скопировать ссылку", systemImage: "link")
                        }
                        if let authorMuted {
                            Button { Task { await changeMute(authorMuted) } } label: {
                                Label(authorMuted ? "Включить уведомления" : "Отключить уведомления", systemImage: authorMuted ? "bell" : "bell.slash")
                            }.disabled(changingMute)
                        }
                        Button(role: user.isBlocked == true ? nil : .destructive) { Task { await toggleBlock() } } label: {
                            Label(user.isBlocked == true ? "Разблокировать" : "Заблокировать", systemImage: "hand.raised")
                        }
                    } label: { tileLabel("Ещё", "ellipsis") }
                }
                Button { Task { await toggleFollow() } } label: {
                    Group {
                        if user.isFollowing == true { Label("Вы подписаны", systemImage: "checkmark") }
                        else if user.followRequested == true { Label("Запрос отправлен", systemImage: "clock") }
                        else { Text("Читать") }
                    }
                    .font(.gram(16, .bold))
                    .frame(maxWidth: .infinity).frame(height: 50)
                    .foregroundStyle(user.isFollowing == true || user.followRequested == true ? Color.white : Color.black)
                    .background(user.isFollowing == true || user.followRequested == true ? AnyShapeStyle(Theme.tile) : AnyShapeStyle(Color.white), in: Capsule())
                }
                .buttonStyle(.plain)
            }
            if isMe && (user.starsBalance != nil || user.profileViews != nil) {
                HStack(spacing: 12) {
                    if let balance = user.starsBalance {
                        NavigationLink { StarsView() } label: {
                            HStack(spacing: 6) {
                                Image(systemName: "star.fill").foregroundStyle(Color(hex: 0xffc342))
                                Text(balance.formatted(.number.locale(Locale(identifier: "ru_RU"))))
                                Image(systemName: "chevron.right").font(.gram(11, .bold)).foregroundStyle(Theme.muted)
                            }
                            .padding(.horizontal, 14).frame(height: 38).background(Theme.surface, in: Capsule())
                        }
                        .buttonStyle(.plain).accessibilityLabel("Баланс звёзд: \(balance)")
                    }
                    Spacer(minLength: 0)
                    if let views = user.profileViews {
                        Label("Просмотры · \(views)", systemImage: "eye")
                            .foregroundStyle(Theme.muted)
                            .accessibilityLabel("Просмотры профиля: \(views)")
                    }
                }
                .font(.gram(14, .semibold)).lineLimit(1).minimumScaleFactor(0.8)
            }
            if let problem { Text(problem).font(.footnote).foregroundStyle(Theme.unread) }
            meta(user)
            if let badges = user.badges, !badges.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    Text("ЗНАЧКИ").font(.gram(12, .semibold)).foregroundStyle(Theme.muted)
                    ScrollView(.horizontal) {
                        HStack(spacing: 8) {
                            ForEach(badges) { badge in
                                Button { openedBadge = badge } label: { BadgeIcon(badge: badge, size: 34) }.buttonStyle(.plain)
                            }
                        }
                    }
                    .scrollIndicators(.hidden)
                }
            }
            if let links = user.profileLinks, !links.isEmpty {
                FlowLinks(links: links, accent: accent)
            }
            if user.profileSongUrl != nil { song(user) }
            if contentOpen && !user.displayedCommunities.isEmpty {
                FeaturedCommunities(slugs: user.displayedCommunities)
            }
            if user.verified {
                Label("Команда GRAM подтвердила, что это официальный профиль.", systemImage: "checkmark.shield.fill")
                    .font(.gram(13)).foregroundStyle(.white.opacity(0.85))
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 14)
    }

    private func tile(_ title: String, _ icon: String, run: @escaping () async -> Void) -> some View {
        Button { Task { await run() } } label: { tileLabel(title, icon) }.buttonStyle(.plain)
    }

    private func tileLabel(_ title: String, _ icon: String) -> some View {
        VStack(spacing: 4) {
            Image(systemName: icon).font(.gram(18, .semibold))
            Text(title).font(.gram(12, .semibold)).lineLimit(1)
        }
        .frame(maxWidth: .infinity).frame(height: 58)
        .glass(RoundedRectangle(cornerRadius: 16, style: .continuous), interactive: true)
    }

    @ViewBuilder
    private func meta(_ user: User) -> some View {
        let rows = metaRows(user)
        if !rows.isEmpty {
            VStack(alignment: .leading, spacing: 0) {
                ForEach(Array(rows.enumerated()), id: \.offset) { index, row in
                    Group {
                        if let url = row.url {
                            Link(destination: url) { metaRow(row) }
                        } else {
                            metaRow(row)
                        }
                    }
                    if index < rows.count - 1 { Theme.line.frame(height: 0.5).padding(.leading, 46) }
                }
            }
            .background(Theme.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        }
    }

    private struct MetaRow { let icon: String; let value: String; let label: String; var url: URL? }

    private func metaRows(_ user: User) -> [MetaRow] {
        var rows: [MetaRow] = []
        if let bio = user.bio, !bio.isEmpty { rows.append(MetaRow(icon: "text.alignleft", value: bio, label: "О себе")) }
        rows.append(MetaRow(icon: "at", value: "@\(user.username)", label: "Имя пользователя"))
        if let place = user.location, !place.isEmpty { rows.append(MetaRow(icon: "mappin.and.ellipse", value: place, label: "Местоположение")) }
        if let birthday = user.birthday, !birthday.isEmpty { rows.append(MetaRow(icon: "gift", value: DateText.day(birthday), label: "День рождения")) }
        if let site = user.websiteUrl, !site.isEmpty { rows.append(MetaRow(icon: "globe", value: site, label: "Сайт", url: URL(string: site.hasPrefix("http") ? site : "https://\(site)"))) }
        if let telegram = user.telegramUrl, !telegram.isEmpty { rows.append(MetaRow(icon: "paperplane", value: telegram, label: "Telegram", url: URL(string: telegram.hasPrefix("http") ? telegram : "https://t.me/\(telegram.replacingOccurrences(of: "@", with: ""))"))) }
        if let github = user.githubUrl, !github.isEmpty { rows.append(MetaRow(icon: "chevron.left.forwardslash.chevron.right", value: github, label: "GitHub", url: URL(string: github.hasPrefix("http") ? github : "https://github.com/\(github)"))) }
        if let joined = user.joinedAt { rows.append(MetaRow(icon: "calendar", value: DateText.day(joined), label: user.registrationNumber.map { "В GRAM с · №\($0)" } ?? "В GRAM с")) }
        return rows
    }

    private func metaRow(_ row: MetaRow) -> some View {
        HStack(alignment: .top, spacing: 14) {
            Image(systemName: row.icon).font(.gram(16)).foregroundStyle(accent).frame(width: 22)
            VStack(alignment: .leading, spacing: 2) {
                Text(row.value).font(.gram(15)).foregroundStyle(row.url == nil ? .white : accent).multilineTextAlignment(.leading)
                Text(row.label).font(.gram(12)).foregroundStyle(Theme.muted)
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 14).padding(.vertical, 10)
    }

    private func song(_ user: User) -> some View {
        Button {
            if player == nil, let url = API.shared.media(user.profileSongUrl) { player = AVPlayer(url: url) }
            if playing { player?.pause() } else { player?.play() }
            playing.toggle()
        } label: {
            HStack(spacing: 12) {
                Image(systemName: playing ? "pause.fill" : "play.fill").font(.gram(16, .bold))
                    .frame(width: 40, height: 40).background(accent, in: Circle()).foregroundStyle(.black)
                VStack(alignment: .leading, spacing: 1) {
                    Text(user.profileSongTitle ?? "Трек профиля").font(.gram(15, .semibold)).lineLimit(1)
                    Text(user.profileSongArtist ?? "").font(.gram(13)).foregroundStyle(Theme.muted).lineLimit(1)
                }
                Spacer()
                Image(systemName: "music.note").foregroundStyle(Theme.muted)
            }
            .padding(10)
            .background(Theme.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        }
        .buttonStyle(.plain)
    }

    private var closedPanel: some View {
        VStack(spacing: 8) {
            Image(systemName: "lock.fill").font(.gram(30)).foregroundStyle(Theme.muted)
            Text("Закрытый аккаунт").font(.gram(17, .bold))
            Text("Подпишитесь, чтобы видеть публикации, истории и подарки.").font(.gram(14)).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
        }
        .padding(32)
    }

    // MARK: Tabs

    private var tabStrip: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 6) {
                ForEach(tabs) { item in
                    Button { withAnimation(motion.layout) { picked = item } } label: {
                        HStack(spacing: 4) {
                            Text(item.title)
                            if item == .gifts, !gifts.isEmpty { Text("\(gifts.count)").foregroundStyle(tab == item ? .black.opacity(0.55) : Theme.muted) }
                            if item == .wall, let count = user?.wallCount, count > 0 { Text("\(count)").foregroundStyle(tab == item ? .black.opacity(0.55) : Theme.muted) }
                        }
                        .font(.gram(14, .bold))
                        .padding(.horizontal, 14).frame(height: 34)
                        .foregroundStyle(tab == item ? Color.black : Color.white)
                        .background {
                            Capsule().fill(Theme.tile)
                            if tab == item {
                                Capsule().fill(.white).matchedGeometryEffect(id: "selection", in: profileSelection)
                            }
                        }
                    }
                    .buttonStyle(GramPress())
                    .accessibilityAddTraits(tab == item ? .isSelected : [])
                }
            }
            .padding(.horizontal, 12).padding(.vertical, 8)
        }
        .scrollIndicators(.hidden)
        .background(.ultraThinMaterial)
        .overlay(alignment: .bottom) {
            Capsule().fill(LinearGradient(colors: theme.isDefault ? [Theme.accent, Theme.accent] : [theme.from, theme.to], startPoint: .leading, endPoint: .trailing))
                .frame(height: 2).opacity(0.7)
        }
    }

    @ViewBuilder
    private var tabContent: some View {
        switch tab {
        case .wall:
            VStack(spacing: 0) {
                if user?.canPostOnWall == true || isMe {
                    Button { writingOnWall = true } label: {
                        Label(isMe ? "Написать на своей стене" : "Написать на стене", systemImage: "square.and.pencil")
                            .font(.gram(15, .semibold)).frame(maxWidth: .infinity).frame(height: 46)
                            .background(Theme.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    }
                    .buttonStyle(.plain).padding(12)
                }
                postList(wall, empty: "На стене пока пусто.")
            }
        case .posts:
            postList(posts, empty: "Публикаций пока нет.")
        case .stories:
            if stories.isEmpty { empty("Историй пока нет.") } else {
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)], spacing: 8) {
                    ForEach(stories) { story in
                        Button { openedStory = story } label: { StoryTile(story: story) }.buttonStyle(.plain)
                    }
                }
                .padding(12)
            }
        case .replies:
            if replies.isEmpty { empty("Ответов пока нет.") } else {
                VStack(spacing: 10) {
                    ForEach(replies) { reply in ReplyCard(reply: reply) }
                }
                .padding(12)
            }
        case .media:
            let media = posts.filter { $0.picture != nil || $0.videoUrl != nil }
            if media.isEmpty { empty("Фото и видео пока нет.") } else {
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 4), count: 3), spacing: 4) {
                    ForEach(media) { post in
                        NavigationLink(value: post) {
                            Color.clear.aspectRatio(1, contentMode: .fit)
                                .overlay {
                                    if post.sensitive == true || post.videoUrl != nil {
                                        Theme.surface.overlay {
                                            Image(systemName: post.sensitive == true ? "eye.slash" : "play.circle.fill")
                                                .font(.title2).accessibilityLabel(post.sensitive == true ? "Материал 18+" : "Видео")
                                        }
                                    } else {
                                        AsyncImage(url: API.shared.media(post.picture)) { phase in
                                            if let image = phase.image { image.resizable().scaledToFill() } else { Theme.surface }
                                        }
                                    }
                                }
                                .clipped()
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(4)
            }
        case .gifts:
            if gifts.isEmpty { empty(isMe ? "Здесь будут подарки, которые вам подарят." : "Подарков пока нет.") } else {
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 3), spacing: 8) {
                    ForEach(gifts) { gift in
                        Button { openedGift = gift } label: { GiftTile(gift: gift) }.buttonStyle(.plain)
                    }
                }
                .padding(12)
            }
        }
    }

    @ViewBuilder
    private func postList(_ list: [Post], empty text: String) -> some View {
        if list.isEmpty { empty(text) } else {
            LazyVStack(spacing: 0) {
                ForEach(list) { post in
                    PostView(post: post)
                }
            }
        }
    }

    private func empty(_ text: String) -> some View {
        Text(text).foregroundStyle(Theme.muted).frame(maxWidth: .infinity).padding(40)
    }

    // MARK: Data

    private func presence(_ user: User) -> String {
        if user.isOnline == true { return "в сети" }
        if user.presenceHidden == true { return "был(а) недавно" }
        if let seen = user.lastSeenAt { return "был(а) \(DateText.short(seen))" }
        return "был(а) недавно"
    }

    private func statusLine(_ user: User) -> String? {
        let parts = [user.statusEmoji, user.statusText].compactMap { $0 }.filter { !$0.isEmpty }
        return parts.isEmpty ? nil : parts.joined(separator: " ")
    }

    private func load() async {
        do {
            let fresh = try await API.shared.get("/api/users/\(username)", as: User.self)
            user = fresh
            problem = nil
            if fresh.isMe == true || fresh.id == session.me?.id { session.me = fresh }
        } catch {
            if let failure = error as? API.Failure, failure.status == 404, !Task.isCancelled,
               let match = try? await API.shared.get("/api/communities/" + username, as: CommunityInfo.self) {
                communityAlias = GramLink(API.shared.url("/c/" + match.slug))
            }
            if !(error is CancellationError) { problem = error.localizedDescription }
            return
        }
        if !isMe {
            authorMuted = try? await API.shared.get("/api/users/\(username)/notification-mute", as: AuthorMute.self).muted
        }
        guard contentOpen else { return }
        async let feed = try? API.shared.get("/api/feed?author=\(username)&limit=100", as: [Post].self)
        async let wallPosts = try? API.shared.get("/api/feed?wall=\(username)&limit=100", as: [Post].self)
        async let storyList = try? API.shared.get("/api/users/\(username)/stories", as: [ProfileStory].self)
        async let replyList = try? API.shared.get("/api/users/\(username)/replies", as: [ProfileReply].self)
        async let giftList = try? API.shared.get("/api/gifts?owner=\(username)", as: [GiftSummary].self)
        posts = await feed ?? posts
        wall = await wallPosts ?? wall
        stories = await storyList ?? stories
        replies = await replyList ?? replies
        gifts = await giftList ?? gifts
    }

    private func openChat() async {
        do { openedChat = try await API.shared.post("/api/chats/direct/\(username)", as: Chat.self) }
        catch { problem = error.localizedDescription }
    }

    private func changeMute(_ muted: Bool) async {
        guard !changingMute else { return }
        changingMute = true
        defer { changingMute = false }
        let path = "/api/users/\(username)/notification-mute"
        do {
            if muted { authorMuted = try await API.shared.delete(path, as: AuthorMute.self).muted }
            else { authorMuted = try await API.shared.put(path, Empty(), as: AuthorMute.self).muted }
            NotificationCenter.default.post(name: .gramNotificationMute, object: username)
        } catch { problem = error.localizedDescription }
    }

    private func toggleFollow() async {
        do {
            if user?.isFollowing == true || user?.followRequested == true {
                try await API.shared.delete("/api/users/\(username)/follow")
            } else {
                _ = try await API.shared.post("/api/users/\(username)/follow", as: FollowState.self)
            }
            await load()
        } catch { problem = error.localizedDescription }
    }

    private func toggleBlock() async {
        do {
            if user?.isBlocked == true { try await API.shared.delete("/api/users/\(username)/block") }
            else { _ = try await API.shared.post("/api/users/\(username)/block", as: Ignored.self) }
            await load()
        } catch { problem = error.localizedDescription }
    }
}

private struct ConnectionsRoute: Identifiable {
    let kind: String
    var id: String { kind }
}

/// «Подписчики» and «Подписки», as the website's connections dialog.
struct ConnectionsView: View {
    let username: String
    let initial: String
    @Environment(\.dismiss) private var dismiss
    @State private var kind = "followers"
    @State private var people: [User] = []
    @State private var query = ""

    var body: some View {
        NavigationStack {
            List {
                Picker("", selection: $kind) {
                    Text("Подписчики").tag("followers")
                    Text("Подписки").tag("following")
                }
                .pickerStyle(.segmented).plainRow()
                SearchField(text: $query).plainRow()
                ForEach(people.filter { query.isEmpty || $0.name.localizedCaseInsensitiveContains(query) || $0.username.localizedCaseInsensitiveContains(query) }) { person in
                    PersonRow(user: person).frame(maxWidth: .infinity, alignment: .leading).rowLink(person.username).listRowBackground(Theme.canvas)
                }
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .background(Theme.canvas)
            .navigationTitle("@\(username)")
            .navigationBarTitleDisplayMode(.inline)
            .navigationDestination(for: String.self) { ProfileView(username: $0) }
            .modifier(PostDestinations())
            .toolbar { ToolbarItem(placement: .topBarTrailing) { Button("Готово") { dismiss() } } }
            .task(id: kind) {
                people = (try? await API.shared.get("/api/users/\(username)/\(kind)", as: [User].self)) ?? []
            }
            .onAppear { kind = initial }
        }
        .preferredColorScheme(.dark)
    }
}

/// The profile's QR code, as the website's QR dialog: a link to /u/<username>.
struct ProfileQRView: View {
    let user: User?

    var body: some View {
        let link = API.shared.url("/u/\(user?.username ?? "")")
        let theme = Looks.theme(user?.profileColor)
        VStack(spacing: 16) {
            ZStack {
                RoundedRectangle(cornerRadius: 28, style: .continuous)
                    .fill(LinearGradient(colors: theme.isDefault ? [Theme.accent, Color(hex: 0xa984ff)] : [theme.from, theme.to], startPoint: .topLeading, endPoint: .bottomTrailing))
                VStack(spacing: 10) {
                    if let image = qr(link.absoluteString) {
                        Image(uiImage: image).interpolation(.none).resizable().scaledToFit()
                            .frame(width: 200, height: 200).padding(12)
                            .background(.white, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                    }
                    Text("@\(user?.username ?? "")").font(.gram(20, .heavy)).foregroundStyle(.black.opacity(0.8))
                }
                .padding(20)
            }
            .frame(width: 280, height: 320)
            ShareLink(item: link) {
                Label("Поделиться ссылкой", systemImage: "square.and.arrow.up")
                    .font(.gram(15, .semibold)).padding(.horizontal, 18).frame(height: 44)
                    .glassCapsule(interactive: true)
            }
            .buttonStyle(.plain)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Theme.canvas)
    }

    private func qr(_ text: String) -> UIImage? {
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(text.utf8)
        filter.correctionLevel = "M"
        guard let output = filter.outputImage?.transformed(by: CGAffineTransform(scaleX: 10, y: 10)),
              let image = CIContext().createCGImage(output, from: output.extent) else { return nil }
        return UIImage(cgImage: image)
    }
}

/// A gift opened from a grid: its art on the backdrop, its name, number and note; the owner can
/// put it in the header or next to the name, as the website's gift menu does.
struct GiftSheet: View {
    let gift: GiftSummary
    var owner = false
    var changed: () -> Void = {}
    @EnvironmentObject private var session: Session
    @Environment(\.dismiss) private var dismiss
    @State private var problem: String?

    var body: some View {
        VStack(spacing: 12) {
            GiftTile(gift: gift).frame(width: 150)
            Text(gift.name ?? "Подарок").font(.gram(22, .bold))
            HStack(spacing: 10) {
                if let serial = gift.serialNumber { Text("#\(serial)") }
                if let model = gift.modelName, !model.isEmpty { Text("· \(model)") }
                if let value = gift.valueStars, value > 0 { Label("\(value)", systemImage: "star.fill").foregroundStyle(Color(hex: 0xffd24b)) }
            }
            .font(.gram(15, .semibold)).foregroundStyle(Theme.muted)
            if let note = gift.message, !note.isEmpty {
                Text("«\(note)»").font(.gram(15)).multilineTextAlignment(.center).padding(.horizontal, 24)
            }
            if let problem { Text(problem).font(.footnote).foregroundStyle(Theme.unread) }
            HStack(spacing: 8) {
                if owner {
                    action("В шапку", "sparkles") { await showcase(ShowcaseInput(featuredGiftId: gift.id)) }
                    action("У имени", "textformat") { await showcase(ShowcaseInput(nameGiftId: gift.id)) }
                }
                ShareLink(item: API.shared.url("/gift/\(gift.id)")) {
                    label("Поделиться", "square.and.arrow.up")
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 16)
        }
        .padding(.vertical, 24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Theme.canvas)
    }

    private func action(_ title: String, _ icon: String, run: @escaping () async -> Void) -> some View {
        Button { Task { await run() } } label: { label(title, icon) }.buttonStyle(.plain)
    }

    private func label(_ title: String, _ icon: String) -> some View {
        VStack(spacing: 3) {
            Image(systemName: icon).font(.gram(17))
            Text(title).font(.gram(12, .semibold))
        }
        .frame(maxWidth: .infinity).frame(height: 56)
        .glass(RoundedRectangle(cornerRadius: 16, style: .continuous), interactive: true)
    }

    private func showcase(_ input: ShowcaseInput) async {
        do {
            session.me = try await API.shared.patch("/api/users/me/showcase", input, as: User.self)
            changed()
            dismiss()
        } catch { problem = error.localizedDescription }
    }
}

struct BadgeIcon: View {
    let badge: Badge
    var size: CGFloat = 32
    var body: some View {
        Group {
            if let link = API.shared.media(badge.imageUrl) {
                AsyncImage(url: link) { phase in
                    if let image = phase.image { image.resizable().scaledToFit() } else { Theme.tile }
                }
            } else {
                Image(systemName: "rosette").font(.gram(size * 0.6)).foregroundStyle(rarityColor)
            }
        }
        .frame(width: size, height: size)
        .padding(4)
        .background(rarityColor.opacity(0.16), in: Circle())
        .accessibilityLabel(badge.title)
    }

    private var rarityColor: Color {
        switch badge.rarity ?? "" {
        case "rare": Color(hex: 0x4aa8ff)
        case "epic": Color(hex: 0xa984ff)
        case "legendary": Color(hex: 0xffd24b)
        default: Color.white.opacity(0.7)
        }
    }
}

struct BadgeSheet: View {
    let badge: Badge
    var body: some View {
        VStack(spacing: 12) {
            BadgeIcon(badge: badge, size: 72)
            Text(badge.title).font(.gram(22, .bold))
            if let text = badge.description, !text.isEmpty {
                Text(text).font(.gram(15)).foregroundStyle(Theme.muted).multilineTextAlignment(.center).padding(.horizontal, 24)
            }
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Theme.canvas)
    }
}

/// Link chips under the details, as profile-link-chips.tsx.
struct FlowLinks: View {
    let links: [ProfileLinkItem]
    var accent: Color

    var body: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 8) {
                ForEach(links, id: \.url) { item in
                    if let url = URL(string: item.url) {
                        Link(destination: url) {
                            Label(item.title?.isEmpty == false ? item.title! : (url.host ?? item.url), systemImage: "link")
                                .font(.gram(14, .semibold)).lineLimit(1)
                                .padding(.horizontal, 12).frame(height: 34)
                                .foregroundStyle(accent)
                                .background(Theme.surface, in: Capsule())
                        }
                    }
                }
            }
        }
        .scrollIndicators(.hidden)
    }
}

struct StoryTile: View {
    let story: ProfileStory
    var body: some View {
        Color.clear.aspectRatio(3 / 4, contentMode: .fit)
            .overlay {
                if story.isVideo {
                    ZStack { Theme.surface; Image(systemName: "play.circle.fill").font(.gram(36)) }
                } else {
                    AsyncImage(url: API.shared.media(story.mediaUrl)) { phase in
                        if let image = phase.image { image.resizable().scaledToFill() } else { Theme.surface }
                    }
                }
            }
            .overlay(alignment: .bottomLeading) {
                VStack(alignment: .leading, spacing: 2) {
                    if let title = story.title, !title.isEmpty { Text(title).font(.gram(13, .semibold)).lineLimit(2) }
                    if let views = story.viewsCount { Label("\(views)", systemImage: "eye").font(.gram(11)) }
                }
                .padding(8)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(LinearGradient(colors: [.clear, .black.opacity(0.7)], startPoint: .top, endPoint: .bottom))
            }
            .overlay(alignment: .topTrailing) {
                if story.highlight == true { Image(systemName: "pin.fill").font(.gram(12)).padding(8) }
            }
            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }
}

extension ProfileStory {
    var isVideo: Bool {
        let path = (mediaUrl ?? "").lowercased()
        return [".mp4", ".mov", ".webm", ".m4v"].contains { path.hasSuffix($0) }
    }
}

/// A story full screen: the picture or the clip, its caption, and delete for its owner.
struct StoryViewer: View {
    let story: ProfileStory
    var mine = false
    var removed: (ProfileStory) -> Void = { _ in }
    @Environment(\.dismiss) private var dismiss
    @State private var player: AVPlayer?

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if story.isVideo, let player {
                VideoPlayer(player: player).ignoresSafeArea()
            } else {
                AsyncImage(url: API.shared.media(story.mediaUrl)) { phase in
                    if let image = phase.image { image.resizable().scaledToFit() } else { ProgressView() }
                }
            }
            VStack {
                HStack {
                    if mine {
                        GlassIconButton(systemName: "trash", label: "Удалить историю") {
                            Task {
                                if (try? await API.shared.delete("/api/users/me/stories/\(story.id)")) != nil {
                                    removed(story)
                                    dismiss()
                                }
                            }
                        }
                    }
                    Spacer()
                    GlassIconButton(systemName: "xmark", label: "Закрыть") { dismiss() }
                }
                .padding()
                Spacer()
                if let title = story.title, !title.isEmpty {
                    Text(title).font(.gram(17, .semibold)).padding().frame(maxWidth: .infinity)
                        .background(LinearGradient(colors: [.clear, .black.opacity(0.7)], startPoint: .top, endPoint: .bottom))
                }
            }
        }
        .onAppear {
            if story.isVideo, let url = API.shared.media(story.mediaUrl) {
                player = AVPlayer(url: url)
                player?.play()
            }
            Task { _ = try? await API.shared.post("/api/stories/\(story.id)/view", as: Ignored.self) }
        }
        .onDisappear { player?.pause() }
        .preferredColorScheme(.dark)
    }
}

/// A reply on the «Ответы» tab: whose post it answered, a quote of it, then the reply.
struct ReplyCard: View {
    let reply: ProfileReply

    var body: some View {
        let parent = reply.parentPost
        NavigationLink(value: Post(id: parent?.id ?? reply.postId ?? "", author: parent?.author, content: parent?.content, imageUrl: parent?.imageUrl)) {
            VStack(alignment: .leading, spacing: 8) {
                if let parent {
                    HStack(spacing: 8) {
                        AvatarView(url: parent.author?.avatarUrl, name: parent.author?.name ?? "?", size: 22)
                        Text("в ответ @\(parent.author?.username ?? "")").font(.gram(13)).foregroundStyle(Theme.muted)
                    }
                    Text(parent.content ?? "").font(.gram(14)).foregroundStyle(Theme.muted).lineLimit(2)
                        .padding(.leading, 10)
                        .overlay(alignment: .leading) { Capsule().fill(Theme.line).frame(width: 2) }
                }
                Text(reply.content).font(.gram(15)).multilineTextAlignment(.leading)
                Text(DateText.short(reply.createdAt)).font(.gram(12)).foregroundStyle(Theme.muted)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(14)
            .background(Theme.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        }
        .buttonStyle(.plain)
    }
}
