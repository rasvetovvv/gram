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
    @State private var panel: ProfilePanel?
    @State private var membership: MembershipBadge?
    @State private var giftFailure: String?
    @State private var giftsLoaded = false
    @State private var writingOnWall = false
    @State private var player: AVPlayer?
    @State private var playing = false
    @State private var authorMuted: Bool?
    @State private var changingMute = false
    @State private var communityAlias: GramLink?
    @Environment(\.gramMotion) private var motion
    @Namespace private var profileSelection

    private var isMe: Bool { user?.isMe == true || (user != nil && user?.id == session.me?.id) }
    private var theme: ProfileTheme { Looks.profile(user) }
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
                    card(user).padding(.horizontal, 10).padding(.top, 6)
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
            GiftSheet(gift: gifts.first { $0.id == gift.id } ?? gift, owner: isMe) { Task { await load() } }
                .environmentObject(session)
                .preferredColorScheme(.dark)
        }
        .sheet(item: $panel) { item in
            if let user { panelView(item, user).preferredColorScheme(.dark) }
        }
        .sheet(item: $openedBadge) { badge in
            BadgeSheet(badge: badge).presentationDetents([.medium, .large]).preferredColorScheme(.dark)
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

    private func accept(_ updated: User) {
        guard isMe, updated.id == user?.id else { return }
        user = updated
        session.me = updated
    }

    @ViewBuilder private func panelView(_ item: ProfilePanel, _ account: User) -> some View {
        switch item {
        case .badges: BadgePicker(changed: accept)
        case .visitors: ProfileVisitors()
        case .note:
            PublicNoteEditor(text: account.note ?? "") { value in
                var next = account
                next.note = value
                accept(next)
            }
        case .stickers:
            StickerEditor(owner: account, changed: accept) { card(account, decorating: true) }
        case .balance:
            StickerEditor(owner: account, balance: true, changed: accept) { balanceTile(account) }
        default: ProfileFacts(user: account, panel: item)
        }
    }

    // MARK: Card

    private func card(_ user: User, decorating: Bool = false) -> some View {
        VStack(alignment: centered ? .center : .leading, spacing: 0) {
            cover(user).frame(height: centered ? 135 : 156)
            VStack(alignment: centered ? .center : .leading, spacing: 6) {
                HStack(alignment: .bottom) {
                    if centered { Spacer(minLength: 0) }
                    RingedAvatar(url: user.avatarUrl, name: user.name, size: 104, ring: user.avatarRing, color: user.profileColor, online: user.isOnline == true, decoration: user.profileDecoration, customAccent: accent)
                        .background(Circle().fill(Theme.canvas).padding(-3))
                    Spacer(minLength: 0)
                }
                .padding(.top, -70)
                .padding(.bottom, user.avatarRing == "laurel" ? 12 : 4)
                nameRow(user)
                if let role = user.roleTitle, !role.isEmpty {
                    Text(role).font(.gram(14, .semibold)).foregroundStyle(Theme.muted)
                }
                HStack(spacing: 8) {
                    if let level = user.ratingLevel, level > 0 {
                        Button { panel = .progress } label: { LevelShield(level: level, color: user.levelColor) }
                            .buttonStyle(.plain)
                    }
                    Text(presence(user)).font(.gram(14, user.isOnline == true ? .medium : .regular))
                        .foregroundStyle(user.isOnline == true ? (theme.isDefault ? Theme.online : accent) : Theme.muted)
                    if let streak = user.streakDays, streak > 0 {
                        Button { panel = .progress } label: {
                            Label("\(streak)", systemImage: "flame.fill").font(.gram(13, .bold))
                                .foregroundStyle(Color(hex: 0xffad48)).padding(.horizontal, 8).padding(.vertical, 4)
                                .background(.orange.opacity(0.13), in: Capsule())
                        }.buttonStyle(.plain)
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
                if isMe && user.canEditNote != false {
                    Button { panel = .note } label: {
                        Label(user.note ?? "Заметка…", systemImage: "square.and.pencil")
                            .font(.subheadline).multilineTextAlignment(.leading).padding(.horizontal, 12).padding(.vertical, 8)
                            .background(Theme.tile, in: RoundedRectangle(cornerRadius: 16))
                    }.buttonStyle(.plain).accessibilityIdentifier("profile.note")
                } else if let note = user.note, !note.isEmpty {
                    Text(note).font(.subheadline).padding(10).background(Theme.tile, in: RoundedRectangle(cornerRadius: 16))
                }
                if isMe { ownerButtons.padding(.top, 8) }
            }
            .padding(.horizontal, 16).padding(.bottom, 16)
        }
        .background {
            ZStack {
                Theme.surface
                if user.profileTint == "card" || centered {
                    LinearGradient(colors: [accent.opacity(0.94), accent.opacity(0.22), Theme.canvas],
                                   startPoint: .top, endPoint: .bottom)
                }
                if centered { CardPattern(slug: user.cardPattern) }
                if !decorating, let stickers = user.stickers, !stickers.isEmpty {
                    StickerLayer(stickers: stickers) { openedGift = $0 }
                }
            }
        }
        .overlay {
            AmbientEffect(kind: user.profileEffect).opacity(0.8).allowsHitTesting(false)
        }
        .modifier(CardFrame(slug: user.cardFrame))
    }

    private func cover(_ user: User) -> some View {
        let header = Array((user.coverGifts ?? []).prefix(4))
        return Color.clear
            .background {
                Group {
                    if let link = API.shared.media(user.coverUrl) {
                        AsyncImage(url: link) { phase in
                            if let image = phase.image { image.resizable().scaledToFill() } else { defaultCover }
                        }
                    } else if !centered { defaultCover }
                }
                .mask(LinearGradient(colors: [.white, .white, centered ? .clear : .white], startPoint: .top, endPoint: .bottom))
            }
            .overlay {
                if !centered { CardPattern(slug: user.cardPattern) }
                if user.profileTint == "strip" {
                    LinearGradient(colors: [accent.opacity(0.55), .clear], startPoint: .top, endPoint: .bottom)
                }
            }
            .overlay {
                GeometryReader { proxy in
                    ForEach(Array(header.enumerated()), id: \.element.id) { index, gift in
                        let width = proxy.size.width
                        let inset = width * 0.18
                        let x = centered ? (index % 2 == 0 ? inset : width - inset) : width * (0.55 + CGFloat(index % 2) * 0.25)
                        let y: CGFloat = index < 2 ? 40 : 102
                        Button { openedGift = gift } label: {
                            GiftArt(gift: gift, size: min(57, width * 0.17), bare: true)
                                .shadow(color: .black.opacity(0.3), radius: 5, y: 4)
                                .contentShape(Rectangle())
                        }.buttonStyle(.plain).position(x: x, y: y)
                    }
                }
            }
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
        let name = StyledName(text: user.name, color: user.profileColor, font: user.nameFont, effect: user.nameEffect, size: 26, weight: .heavy, overrideTheme: theme)
            .shadow(color: plate == "engraved" ? .white.opacity(0.25) : .clear, radius: 0, y: 1)
        let marks = HStack(spacing: 5) {
            if user.wearsCrown {
                Button { panel = .progress } label: { Image(systemName: "crown.fill").foregroundStyle(.yellow) }.buttonStyle(.plain)
            }
            if user.isAdmin == true || user.verified || !(user.nameMarks ?? []).isEmpty {
                Button { panel = .marks } label: {
                    HStack(spacing: 4) {
                        if user.isAdmin == true { AdminMark(size: 19) }
                        if user.verified { VerifiedMark(size: 19) }
                        NameMarks(marks: user.nameMarks, size: 19)
                    }
                }.buttonStyle(.plain).accessibilityIdentifier("profile.marks")
            }
            if user.isPremium == true {
                NavigationLink { PremiumView() } label: { PremiumMark(size: 20, color: user.profileColor) }.buttonStyle(.plain)
            }
            if let gift = user.identityGift(in: gifts) {
                Button { openedGift = gift } label: {
                    GiftArt(gift: gift, size: 28, bare: true)
                        .frame(width: 44, height: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Открыть подарок у имени")
                .accessibilityIdentifier("profile.nameGift")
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
            if user.isBanned == true || user.heavilyReported == true {
                Label(user.isBanned == true ? (user.banReason ?? "Аккаунт заблокирован") : "На этот аккаунт поступило много жалоб",
                      systemImage: "exclamationmark.triangle.fill").foregroundStyle(.orange).font(.subheadline)
            }
            if isMe {
                HStack(spacing: 8) {
                    if let views = user.profileViews {
                        Button { panel = .visitors } label: { Label("\(views)", systemImage: "eye") }
                            .accessibilityLabel("Посетители профиля: \(views)").accessibilityIdentifier("profile.visitors")
                    }
                    Button { panel = .stickers } label: { Label("Наклейки", systemImage: "square.on.square") }
                        .accessibilityIdentifier("profile.stickers")
                    Button { panel = .badges } label: { Label("Значки", systemImage: "rosette") }
                        .accessibilityIdentifier("profile.badges")
                }.font(.gram(13, .semibold)).lineLimit(1).minimumScaleFactor(0.78)
                    .buttonStyle(.bordered).buttonBorderShape(.capsule).tint(.white).frame(maxWidth: .infinity)
                if user.starsBalance != nil {
                    balanceTile(user)
                        .overlay {
                            if let stickers = user.balanceStickers, !stickers.isEmpty {
                                StickerLayer(stickers: stickers, fraction: 0.22) { openedGift = $0 }
                            }
                        }
                        .overlay(alignment: .trailing) {
                            Button { panel = .balance } label: {
                                Image(systemName: "square.on.square").frame(width: 44, height: 44).background(.thinMaterial, in: Circle())
                            }.accessibilityLabel("Наклейки баланса").padding(.trailing, 10)
                        }
                }
            }
            if let problem { Text(problem).font(.footnote).foregroundStyle(Theme.unread) }
            meta(user)
            if let tags = user.extraTags, !tags.isEmpty {
                ScrollView(.horizontal) {
                    HStack {
                        ForEach(tags, id: \.self) { tag in
                            Link("#" + tag, destination: API.shared.url("/tags/" + tag))
                                .font(.subheadline.bold()).padding(.horizontal, 11).padding(.vertical, 7)
                                .foregroundStyle(.white).background(accent.opacity(0.17), in: Capsule())
                        }
                    }
                }.scrollIndicators(.hidden)
            }
            let badges = user.displayedBadges
            if !badges.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        Text("ЗНАЧКИ").font(.gram(12, .semibold)).foregroundStyle(Theme.muted)
                        if isMe { Button("Изменить") { panel = .badges }.font(.footnote.weight(.medium)) }
                    }
                    ScrollView(.horizontal) {
                        HStack(spacing: 8) {
                            ForEach(badges) { badge in
                                Button { openedBadge = badge } label: { BadgeIcon(badge: badge, size: 39) }.buttonStyle(.plain).accessibilityIdentifier("profile.badge." + badge.slug)
                            }
                        }
                    }
                    .scrollIndicators(.hidden)
                }
            }
            if let links = user.profileLinks, !links.isEmpty {
                FlowLinks(links: links, accent: accent)
            }
            if let membership { MembershipRow(badge: membership) }
            if user.profileSongUrl != nil { song(user) }
            if contentOpen && !user.displayedCommunities.isEmpty {
                FeaturedCommunities(slugs: user.displayedCommunities)
            }
            if user.verified {
                Button { panel = .verification } label: {
                    Label {
                        Text("Команда GRAM подтвердила, что это официальный профиль.").multilineTextAlignment(.leading)
                    } icon: { Image(systemName: "checkmark.shield").foregroundStyle(Theme.accent) }
                }.buttonStyle(.plain).font(.gram(13)).foregroundStyle(.white.opacity(0.9))
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 14)
    }

    private func balanceTile(_ user: User) -> some View {
        NavigationLink { StarsView() } label: {
            HStack(spacing: 10) {
                Image(systemName: "star.fill").foregroundStyle(Color(hex: 0xffc342)).font(.title2)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Баланс Stars").foregroundStyle(Theme.muted).font(.caption)
                    Text((user.starsBalance ?? 0).formatted(.number.locale(Locale(identifier: "ru_RU"))))
                        .font(.gram(18, .bold)).lineLimit(1).minimumScaleFactor(0.7)
                }
                Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(Theme.muted)
                Spacer(minLength: 44)
            }.padding(.horizontal, 16).frame(height: 76)
                .background(LinearGradient(colors: [accent.opacity(0.23), Theme.surface], startPoint: .leading, endPoint: .trailing),
                            in: RoundedRectangle(cornerRadius: 20))
        }.buttonStyle(.plain)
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
        if let number = user.anonymousNumber, !number.isEmpty {
            rows.append(MetaRow(icon: "phone.fill", value: number, label: "Анонимный номер"))
        }
        let handles = ([user.username] + (user.relatedUsernames ?? []).filter { $0 != user.username }).map { "@" + $0 }
        rows.append(MetaRow(icon: "at", value: handles.joined(separator: "  "), label: "Имя пользователя"))
        if let name = user.organization, !name.isEmpty {
            rows.append(MetaRow(icon: "building.2.fill", value: name, label: "Организация"))
        }
        if let wallet = user.tonWallet, !wallet.isEmpty {
            rows.append(MetaRow(icon: "wallet.pass.fill", value: wallet, label: "Кошелёк TON"))
        }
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
            ProfileTileIcon(symbol: row.icon, style: user?.profileIcons ?? "color", accent: accent)
            VStack(alignment: .leading, spacing: 2) {
                Text(row.value).font(.gram(15)).foregroundStyle(row.url == nil ? .white : accent).multilineTextAlignment(.leading)
                    .textSelection(.enabled)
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
            if let giftFailure {
                Text(giftFailure).foregroundStyle(Theme.unread)
                Button("Повторить") { Task { await load() } }
            } else if !giftsLoaded { ProgressView().padding() }
            else if gifts.isEmpty { empty(isMe ? "Здесь будут подарки, которые вам подарят." : "Подарков пока нет.") } else {
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 3), spacing: 8) {
                    ForEach(gifts) { gift in
                        Button { openedGift = gift } label: {
                            GiftTile(gift: gift).overlay(alignment: .topLeading) {
                                if gift.hiddenInProfile == true || gift.isPinned == true {
                                    Image(systemName: gift.hiddenInProfile == true ? "eye.slash.fill" : "pin.fill")
                                        .font(.caption).padding(6).background(.black.opacity(0.52), in: Circle()).padding(6)
                                }
                            }
                        }.buttonStyle(.plain)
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
        guard contentOpen else {
            gifts = []; membership = nil; posts = []; stories = []; replies = []; wall = []
            return
        }
        async let org = try? API.shared.get("/api/users/\(username)/organization", as: MembershipBadge?.self)
        async let feed = try? API.shared.get("/api/feed?author=\(username)&limit=100", as: [Post].self)
        async let wallPosts = try? API.shared.get("/api/feed?wall=\(username)&limit=100", as: [Post].self)
        async let storyList = try? API.shared.get("/api/users/\(username)/stories", as: [ProfileStory].self)
        async let replyList = try? API.shared.get("/api/users/\(username)/replies", as: [ProfileReply].self)
        async let giftList = API.shared.get("/api/gifts?owner=\(username)", as: [GiftSummary].self)
        posts = await feed ?? posts
        wall = await wallPosts ?? wall
        stories = await storyList ?? stories
        replies = await replyList ?? replies
        membership = await org
        do {
            gifts = try await giftList
            giftFailure = nil
            giftsLoaded = true
        } catch { if !Task.isCancelled { giftFailure = error.localizedDescription } }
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
/// Keep the exit outside the scrolling artwork, including when the sheet fills the screen.
struct GiftDetailContainer<Content: View>: View {
    @Environment(\.dismiss) private var dismiss
    var busy = false
    @ViewBuilder let content: () -> Content

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 12) {
                Text("Подарок").font(.headline)
                Spacer()
                if busy { ProgressView() }
                Button { dismiss() } label: {
                    Image(systemName: "xmark").font(.system(size: 15, weight: .bold))
                        .foregroundStyle(.primary)
                        .frame(width: 34, height: 34).background(Theme.tile, in: Circle())
                        .frame(width: 44, height: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Закрыть подарок")
                .accessibilityIdentifier("gift.close")
            }
            .padding(.leading, 20).padding(.trailing, 10).padding(.top, 8)
            ScrollView {
                content().frame(maxWidth: .infinity)
            }
            .disabled(busy)
        }
        .background(Theme.canvas)
        .presentationDetents([.height(470), .large])
        .presentationDragIndicator(.visible)
    }
}

struct GiftSheet: View {
    let gift: GiftSummary
    var owner = false
    var changed: () -> Void = {}
    @EnvironmentObject private var session: Session
    @Environment(\.dismiss) private var dismiss
    @State private var problem: String?
    @State private var saving = false
    @State private var confirmingHide = false
    @State private var visible = false
    private let slots = ["featured", "cover2", "cover3", "cover4", "name"]
    private struct Slot: Encodable { let slot: String }
    private struct Visibility: Encodable { let hidden: Bool }

    var body: some View {
        GiftDetailContainer(busy: saving) {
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
                        if gift.hiddenInProfile != true {
                            Menu {
                                ForEach(Array(slots.enumerated()), id: \.element) { index, slot in
                                    let locked = index > 0 && session.me?.isPremium != true
                                    let selected = gift.showcasedAs == slot
                                    Button { Task { await update(slot) } } label: {
                                        Label(index == 4 ? "У имени" : "На обложке · \(index + 1)",
                                              systemImage: selected ? "checkmark" : locked ? "lock" : "sparkles")
                                    }.disabled(selected || locked)
                                }
                                if let slot = gift.showcasedAs, slots.contains(slot) {
                                    Button("Убрать с витрины", role: .destructive) { Task { await update("clear") } }
                                }
                            } label: { label("Витрина", "sparkles") }
                                .accessibilityIdentifier("gift.slots")
                        }
                        Menu {
                            if gift.hiddenInProfile == true {
                                Button("Показать в профиле") { Task { await update("show") } }
                            } else {
                                Button(gift.isPinned == true ? "Открепить" : "Закрепить") { Task { await update("pin") } }
                                Button("Скрыть из профиля", role: .destructive) { confirmingHide = true }
                            }
                        } label: { label("Коллекция", "ellipsis.circle") }
                    }
                    ShareLink(item: API.shared.url("/gift/\(gift.id)")) {
                        label("Поделиться", "square.and.arrow.up")
                    }
                    .buttonStyle(.plain)
                }
                .padding(.horizontal, 16)
            }
            .padding(.top, 10).padding(.bottom, 24)
        }
        .onAppear { visible = true }
        .onDisappear { visible = false }
        .confirmationDialog("Скрыть подарок?", isPresented: $confirmingHide, titleVisibility: .visible) {
            Button("Скрыть", role: .destructive) { Task { await update("hide") } }
        } message: { Text("Подарок исчезнет из публичной коллекции и с витрины. Закрепление будет снято.") }
    }

    private func label(_ title: String, _ icon: String) -> some View {
        VStack(spacing: 3) {
            Image(systemName: icon).font(.gram(17))
            Text(title).font(.gram(12, .semibold))
        }
        .frame(maxWidth: .infinity).frame(height: 56)
        .glass(RoundedRectangle(cornerRadius: 16, style: .continuous), interactive: true)
    }

    private func update(_ action: String) async {
        guard owner && !saving else { return }
        saving = true
        defer { saving = false }
        let base = "/api/gifts/" + gift.id
        do {
            switch action {
            case "clear":
                guard let slot = gift.showcasedAs, slots.contains(slot) else { return }
                session.me = try await API.shared.delete("/api/users/me/showcase/" + slot, as: User.self)
            case "pin":
                if gift.isPinned == true { try await API.shared.delete(base + "/pin") }
                else { _ = try await API.shared.post(base + "/pin", as: GiftSummary.self) }
            case "hide", "show":
                _ = try await API.shared.patch(base + "/visibility", Visibility(hidden: action == "hide"), as: GiftSummary.self)
            default:
                guard slots.contains(action) else { return }
                session.me = try await API.shared.put(base + "/showcase", Slot(slot: action), as: User.self)
            }
            changed()
            if visible { dismiss() }
        } catch { problem = error.localizedDescription }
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
