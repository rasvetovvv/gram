import SwiftUI

struct AvatarView: View {
    let url: String?
    let name: String
    var size: CGFloat = 54
    var online = false

    var body: some View {
        ZStack(alignment: .bottomTrailing) {
            Group {
                if let link = API.shared.media(url) {
                    AsyncImage(url: link) { phase in
                        if let image = phase.image { image.resizable().scaledToFill() } else { placeholder }
                    }
                } else {
                    placeholder
                }
            }
            .frame(width: size, height: size)
            .clipShape(Circle())
            if online {
                Circle().fill(Theme.online)
                    .frame(width: size * 0.24, height: size * 0.24)
                    .overlay(Circle().stroke(Theme.canvas, lineWidth: 3))
            }
        }
        .accessibilityHidden(true)
    }

    private var placeholder: some View {
        let colors = Theme.palette(for: name)
        return ZStack {
            LinearGradient(colors: [colors.0, colors.1], startPoint: .topLeading, endPoint: .bottomTrailing)
            Text(initials).font(.gram(size * 0.36, .bold)).foregroundStyle(.black.opacity(0.62))
        }
    }

    private var initials: String {
        let parts = name.split(separator: " ").prefix(2)
        return parts.compactMap { $0.first.map(String.init) }.joined().uppercased()
    }
}

/// GRAM's verified mark: the scalloped blue badge the website and the Android app draw.
struct VerifiedMark: View {
    var size: CGFloat = 16
    var body: some View {
        Image("gram_verified").resizable().scaledToFit().frame(width: size, height: size)
            .accessibilityLabel("Подтверждённый аккаунт")
    }
}

/// The website's Premium star (premium-mark.tsx): the profile's accent, or Premium violet.
struct PremiumMark: View {
    var size: CGFloat = 16
    var color: String?
    var body: some View {
        let theme = Looks.theme(color)
        Image("gram_premium").renderingMode(.template).resizable().scaledToFit().frame(width: size, height: size)
            .foregroundStyle(theme.isDefault ? Color(hex: 0x8f7dff) : theme.accent)
            .accessibilityLabel("GRAM Premium")
    }
}

/// The staff mark: the scalloped badge in violet with a V (admin-mark.tsx).
struct AdminMark: View {
    var size: CGFloat = 16
    var body: some View {
        Image("gram_admin").resizable().scaledToFit().frame(width: size, height: size)
            .accessibilityLabel("Администратор GRAM")
    }
}

/// A name as GRAM draws it everywhere: the owner's colour, face and effect, then the marks.
struct NameLine: View {
    let user: User?
    var size: CGFloat = 16
    var weight: Font.Weight = .semibold
    var body: some View {
        HStack(spacing: 4) {
            StyledName(text: user?.name ?? "", color: user?.profileColor, font: user?.nameFont, effect: user?.nameEffect, size: size, weight: weight)
            if user?.verified == true { VerifiedMark(size: size * 0.95) }
            NameMarks(marks: user?.nameMarks, size: size * 0.95)
            if user?.isPremium == true { PremiumMark(size: size * 0.95, color: user?.profileColor) }
            if let gift = user?.nameGift { GiftArt(gift: gift, size: size * 1.15) }
        }
    }
}

/// A gift as the Android chat cell draws it: the gift on its backdrop (a collectible on its
/// model's colours with the symbol pattern), who sent it, what can be done with it, "View".
struct GiftCard: View {
    let gift: GiftSummary
    let fromName: String?
    let mine: Bool
    var time: String

    var body: some View {
        VStack(spacing: 0) {
            ZStack {
                backdrop
                GiftArt(gift: gift, size: 96)
            }
            .frame(height: 140)
            .overlay(alignment: .topTrailing) {
                if let serial = gift.serialNumber, gift.isUpgraded {
                    Ribbon(text: "#\(serial)")
                }
            }
            .clipped()
            VStack(spacing: 6) {
                Text(title).font(.gram(16, .semibold)).multilineTextAlignment(.center)
                Text(subtitle).font(.gram(13)).foregroundStyle(.white.opacity(0.78)).multilineTextAlignment(.center)
                Text("Посмотреть")
                    .font(.gram(14, .semibold))
                    .padding(.horizontal, 18).frame(height: 36)
                    .glassCapsule(interactive: true)
                    .padding(.top, 6)
                Text(time).font(.gram(12)).foregroundStyle(.white.opacity(0.55)).padding(.top, 2)
            }
            .padding(.horizontal, 16).padding(.vertical, 12)
        }
        .frame(width: 262)
        .glass(RoundedRectangle(cornerRadius: 22, style: .continuous))
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
    }

    private var title: String {
        if gift.isUpgraded, let name = gift.name {
            return gift.serialNumber.map { "\(name) #\($0)" } ?? name
        }
        if mine { return "Подарок" }
        return fromName.map { "Подарок от \($0)" } ?? "Подарок"
    }

    private var subtitle: String {
        if gift.isUpgraded, let name = gift.name {
            let number = gift.serialNumber.map { " #\($0)" } ?? ""
            return "Коллекционный подарок «\(name)\(number)» — его можно передать или выставить на продажу."
        }
        if mine { return "Получатель может показать этот подарок на своей странице." }
        return "Покажите этот подарок на своей странице."
    }

    @ViewBuilder private var backdrop: some View {
        if gift.isUpgraded, let center = Color(css: gift.accent) {
            let edge = Color(css: gift.backdropEdge) ?? center.opacity(0.6)
            RadialGradient(colors: [center, edge], center: .center, startRadius: 4, endRadius: 150)
        } else {
            RadialGradient(colors: [Color(hex: 0x3a3550), Color(hex: 0x1d1b28)], center: .center, startRadius: 4, endRadius: 150)
        }
    }
}

struct GiftArt: View {
    let gift: GiftSummary
    var size: CGFloat
    var body: some View {
        Group {
            if let link = API.shared.media(gift.imageUrl) {
                AsyncImage(url: link) { phase in
                    if let image = phase.image { image.resizable().scaledToFit() } else { ProgressView().tint(.white) }
                }
            } else {
                Image(systemName: "gift.fill").resizable().scaledToFit().foregroundStyle(.white.opacity(0.85)).padding(size * 0.18)
            }
        }
        .frame(width: size, height: size)
        .shadow(color: .black.opacity(0.35), radius: 10, y: 6)
        .accessibilityLabel(gift.name ?? "Подарок")
    }
}

struct Ribbon: View {
    let text: String
    var body: some View {
        Text(text)
            .font(.gram(11, .bold))
            .foregroundStyle(.white)
            .frame(width: 124).padding(.vertical, 3)
            .background(Theme.accent)
            .rotationEffect(.degrees(45))
            .offset(x: 30, y: 18)
    }
}
