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
    @State private var showingQR = false
    @State private var openedGift: GiftSummary?

    private let general: [SettingItem] = [
        SettingItem(title: "Аккаунт", subtitle: "Имя, ник и «О себе»", icon: "person.circle", value: nil, route: .account),
        SettingItem(title: "Настройки чатов", subtitle: "Шрифт, размер и оформление диалогов", icon: "bubble.left", value: nil, route: .chatDesign),
        SettingItem(title: "Конфиденциальность", subtitle: "Кто видит профиль и активность", icon: "key", value: nil, route: .privacy),
        SettingItem(title: "Telegram", subtitle: "Привязка аккаунта — по желанию", icon: "paperplane", value: nil),
        SettingItem(title: "Уведомления", subtitle: "Сообщения, реакции и события", icon: "speaker.wave.2", value: nil, route: .notifications),
        SettingItem(title: "Данные и память", subtitle: "Кэш медиа и место на устройстве", icon: "chart.pie", value: nil),
        SettingItem(title: "История активности", subtitle: "Входы, действия и события", icon: "clock.arrow.circlepath", value: nil),
        SettingItem(title: "Сохранённое", subtitle: "Закладки и важные публикации", icon: "folder", value: nil, route: .saved),
        SettingItem(title: "Устройства и безопасность", subtitle: "Сессии, вход и защита аккаунта", icon: "laptopcomputer", value: nil, route: .devices),
        SettingItem(title: "Оформление", subtitle: "Тема, цвета и внешний вид", icon: "lightbulb", value: nil, route: .appearance),
        SettingItem(title: "Язык", subtitle: "", icon: "globe", value: "Русский")
    ]
    private let features: [SettingItem] = [
        SettingItem(title: "GRAM Premium", subtitle: "Больше возможностей и оформления", icon: "star", value: nil, route: .premium),
        SettingItem(title: "Звёзды", subtitle: "Баланс и история операций", icon: "star.circle", value: nil, route: .stars),
        SettingItem(title: "Подарки", subtitle: "Витрина и полученные подарки", icon: "gift", value: nil, route: .gifts),
        SettingItem(title: "Магазин подарков", subtitle: "Подарить себе или другу", icon: "bag", value: nil, route: .shop),
        SettingItem(title: "Папки", subtitle: "Папки чатов", icon: "folder.badge.plus", value: nil, route: .folders),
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
        .sheet(item: $openedGift) { gift in
            GiftSheet(gift: gift) {
                Task {
                    if let me = session.me, let fresh = try? await API.shared.get("/api/users/" + me.username, as: User.self),
                       session.me?.id == fresh.id { session.me = fresh }
                }
            }
        }
        .sheet(isPresented: $showingQR) {
            ProfileQRView(user: session.me).presentationDetents([.medium, .large]).preferredColorScheme(.dark)
        }
        .rootScreen()
        .navigationDestination(for: String.self) { ProfileView(username: $0) }
        .modifier(PostDestinations())
        .navigationDestination(for: SettingsRoute.self) { route in
            switch route {
            case .account: ProfileEditView()
            case .appearance: AppearanceView()
            case .privacy: PrivacyView()
            case .notifications: NotificationSettingsView()
            case .devices: DevicesView()
            case .saved: PostListView(title: "Сохранённое", source: "/api/feed/bookmarks")
            case .gifts: GiftsView(username: session.me?.username ?? "")
            case .stars: StarsView()
            case .premium: PremiumView()
            case .shop: GiftShopView()
            case .folders: ChatFoldersView()
            case .chatDesign: ChatDesignView()
            }
        }
        .confirmationDialog("Выйти из аккаунта?", isPresented: $confirmSignOut) {
            Button("Выйти", role: .destructive) { Task { await session.signOut() } }
        }
    }

    private var header: some View {
        let me = session.me
        let palette = Looks.profile(me)
        let accent = palette.isDefault ? Theme.accent : palette.accent
        return VStack(spacing: 5) {
            ZStack {
                ForEach(Array((me?.coverGifts ?? []).prefix(6).enumerated()), id: \.offset) { index, gift in
                    Button { openedGift = gift } label: {
                        GiftArt(gift: gift, size: 38, bare: true)
                            .shadow(color: accent.opacity(0.21), radius: 6, y: 4)
                            .frame(width: 44, height: 44).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("settings.cover." + gift.id)
                    .offset(coverOffset(index))
                }
                RingedAvatar(url: me?.avatarUrl, name: me?.name ?? "G", size: 104, ring: me?.avatarRing, color: me?.profileColor, decoration: me?.profileDecoration, customAccent: accent)
            }
            .frame(height: 148)
            HStack(spacing: 0) {
                NameLine(user: me, size: 22, weight: .bold, showsGift: false).minimumScaleFactor(0.78)
                if let gift = me?.nameGift ?? me?.featuredGift {
                    Button { openedGift = gift } label: {
                        GiftArt(gift: gift, size: 28, bare: true)
                            .frame(width: 44, height: 44).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Открыть подарок у имени")
                    .accessibilityIdentifier("settings.nameGift")
                }
            }
            .padding(.horizontal, 16)
            Text(me?.presenceHidden == true ? "был(а) недавно" : "В сети")
                .foregroundStyle(accent).font(.gram(14, .medium))
            Text("@\(me?.username ?? "")").foregroundStyle(Theme.muted).font(.gram(14))
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 14).padding(.bottom, 20)
        .background {
            StickerLayer(stickers: me?.stickers ?? []) { _ in }.allowsHitTesting(false).accessibilityHidden(true)
            RadialGradient(colors: [accent.opacity(0.25), .clear], center: UnitPoint(x: 0.5, y: 0.3),
                           startRadius: 12, endRadius: 190)
                .ignoresSafeArea(edges: .top)
        }
        .overlay(alignment: .topTrailing) {
            GlassIconButton(systemName: "qrcode", label: "QR-код профиля") { showingQR = true }
                .padding(.trailing, 16).padding(.top, 4)
        }
    }

    private func coverOffset(_ index: Int) -> CGSize {
        let spots: [CGSize] = [.init(width: -92, height: -44), .init(width: 88, height: -32),
                               .init(width: 104, height: 32), .init(width: -100, height: 32),
                               .init(width: -132, height: -12), .init(width: 140, height: -12)]
        return spots[index % spots.count]
    }

    private func groupTitle(_ text: String) -> some View {
        Text(text.uppercased()).font(.gram(13)).foregroundStyle(Theme.muted)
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
            Image(systemName: icon).font(.gram(17)).frame(width: 38, height: 38).background(Theme.tile, in: Circle())
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.gram(16))
                if !subtitle.isEmpty {
                    Text(subtitle).font(.gram(13.5)).foregroundStyle(Theme.muted)
                        .lineLimit(2).fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer()
            if let value { Text(value).foregroundStyle(Theme.muted) }
            if destination || route != nil {
                Image(systemName: "chevron.right").font(.gram(13, .semibold)).foregroundStyle(.white.opacity(0.45))
            }
        }
        .padding(.horizontal, 14).padding(.vertical, 10).frame(minHeight: 60)
        .contentShape(Rectangle())
        if destination, let me = session.me {
            NavigationLink(value: me.username) { content }.buttonStyle(.plain)
        } else if let route {
            NavigationLink(value: route) { content }.buttonStyle(.plain)
        } else {
            content.foregroundStyle(Theme.muted).accessibilityHint("Раздел пока недоступен")
        }
    }
}

/// A profile: cover, avatar, name with the verified line, actions in glass, about, gifts.
/// A gift on a profile: a collectible on its model's backdrop with its number, others on a tile.
struct GiftTile: View {
    let gift: GiftSummary
    var body: some View {
        Color.clear.aspectRatio(1, contentMode: .fit)
            .overlay {
                GeometryReader { proxy in
                    let side = min(proxy.size.width, proxy.size.height)
                    GiftArt(gift: gift, size: side)
                        .overlay(alignment: .topTrailing) {
                            if side >= 94, gift.isUpgraded, let serial = gift.serialNumber {
                                Text("#\(serial)").font(.gram(9.5, .bold)).foregroundStyle(.black)
                                    .frame(width: 92).padding(.vertical, 2).background(.white.opacity(0.92))
                                    .rotationEffect(.degrees(45)).offset(x: 24, y: 14)
                            }
                        }
                        .clipShape(RoundedRectangle(cornerRadius: min(side * 0.2, 18), style: .continuous))
                }
            }
            .contentShape(Rectangle())
    }
}
