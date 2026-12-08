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
        SettingItem(title: "Оформление", subtitle: "Тема, цвета и внешний вид", icon: "lightbulb", value: nil, route: .appearance),
        SettingItem(title: "Язык", subtitle: "", icon: "globe", value: "Русский")
    ]
    private let features: [SettingItem] = [
        SettingItem(title: "GRAM Premium", subtitle: "Больше возможностей и оформления", icon: "star", value: nil, route: .premium),
        SettingItem(title: "Звёзды", subtitle: "Баланс и история операций", icon: "star.circle", value: nil, route: .stars),
        SettingItem(title: "Подарки", subtitle: "Витрина и полученные подарки", icon: "gift", value: nil, route: .gifts),
        SettingItem(title: "Магазин подарков", subtitle: "Подарить себе или другу", icon: "bag", value: nil, route: .shop),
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
                RingedAvatar(url: me?.avatarUrl, name: me?.name ?? "G", size: 104, ring: me?.avatarRing, color: me?.profileColor)
            }
            .frame(height: 124)
            NameLine(user: me, size: 22, weight: .bold)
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
/// A gift on a profile: a collectible on its model's backdrop with its number, others on a tile.
struct GiftTile: View {
    let gift: GiftSummary
    var body: some View {
        ZStack(alignment: .topTrailing) {
            Group {
                if gift.isUpgraded, let center = Color(css: gift.accent) {
                    RadialGradient(colors: [center, Color(css: gift.backdropEdge) ?? center.opacity(0.6)], center: .center, startRadius: 2, endRadius: 80)
                } else {
                    Theme.surface
                }
            }
            GiftArt(gift: gift, size: 56).frame(maxWidth: .infinity, maxHeight: .infinity)
            if gift.isUpgraded, let serial = gift.serialNumber {
                Text("#\(serial)").font(.system(size: 9.5, weight: .bold)).foregroundStyle(.black)
                    .frame(width: 92).padding(.vertical, 2).background(.white.opacity(0.92))
                    .rotationEffect(.degrees(45)).offset(x: 24, y: 14)
            }
        }
        .aspectRatio(1, contentMode: .fit)
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }
}
