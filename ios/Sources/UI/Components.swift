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
    var showsGift = true
    var body: some View {
        HStack(spacing: 4) {
            if user?.isAdmin == true { AdminMark(size: size * 0.95) }
            StyledName(text: user?.name ?? "", color: user?.profileColor, font: user?.nameFont, effect: user?.nameEffect, size: size, weight: weight, overrideTheme: Looks.profile(user))
            if user?.verified == true { VerifiedMark(size: size * 0.95) }
            NameMarks(marks: user?.nameMarks, size: size * 0.95)
            if user?.isPremium == true { PremiumMark(size: size * 0.95, color: user?.profileColor) }
            if showsGift, let gift = user?.nameGift ?? user?.featuredGift { GiftArt(gift: gift, size: size * 1.15, bare: true) }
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
                GiftBackdrop(gift: gift, tile: 30)
                GiftArt(gift: gift, size: 112, bare: true)
                if gift.isUpgraded { GiftSparkles(count: 5, size: 140) }
            }
            .frame(height: 150)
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

}

/// Where the website's gift artwork lives (web/src/lib/api.ts giftStickerUrl / giftSymbolUrl):
/// behind GRAM's own proxy, as PNGs sized for the tile.
enum GiftArtwork {
    static func slug(_ name: String) -> String {
        let lowered = name.trimmingCharacters(in: .whitespaces).lowercased().replacingOccurrences(of: "'", with: "")
        var out = ""
        var dash = false
        for scalar in lowered.unicodeScalars {
            if ("a"..."z").contains(scalar) || ("0"..."9").contains(scalar) {
                out.unicodeScalars.append(scalar)
                dash = false
            } else if !dash && !out.isEmpty {
                out.append("-")
                dash = true
            }
        }
        while out.hasSuffix("-") { out.removeLast() }
        return out
    }

    static func sticker(design: String, model: String?, size: Int) -> URL? {
        let base = slug(design)
        guard !base.isEmpty else { return nil }
        let path = model.map { "model/\(base)/\(slug($0))" } ?? "original/\(base)"
        return API.shared.url("/api/gifts/art/\(path)?ext=png&size=\(size)")
    }

    static func symbol(design: String, symbol: String?) -> URL? {
        let base = slug(design)
        guard !base.isEmpty, let symbol, !symbol.isEmpty else { return nil }
        return API.shared.url("/api/gifts/art/symbol/\(base)/\(slug(symbol))?ext=png&size=64")
    }

    /// The website draws its eight plain gifts as emoji (gift-art.tsx REGULAR_ART).
    static let regular: [String: String] = [
        "regular-heart": "❤️", "regular-bear": "🧸", "regular-rose": "🌹", "regular-bouquet": "💐",
        "regular-cake": "🎂", "regular-rocket": "🚀", "regular-trophy": "🏆", "regular-ring": "💍"
    ]
}

extension GiftSummary {
    /// The design a minted item belongs to: its own design slug, or its slug without the serial.
    var design: String {
        if let designSlug, !designSlug.isEmpty { return designSlug }
        if let slug, let range = slug.range(of: "-[0-9]+$", options: .regularExpression) { return String(slug[..<range.lowerBound]) }
        return slug ?? name ?? ""
    }
    var wornModel: String? {
        guard isUpgraded else { return nil }
        let value = (model?.isEmpty == false ? model : nil) ?? (modelName?.isEmpty == false ? modelName : nil)
        return value
    }
    var symbolName: String? { isUpgraded ? (symbol?.isEmpty == false ? symbol : pattern) : nil }
}

/// The collectible's backdrop: its model's colours as a radial gradient, with its symbol tiled
/// over it in the pattern colour at 22% (gift-art.tsx GiftBackdrop / PatternLayer).
struct GiftBackdrop: View {
    let gift: GiftSummary
    var tile: CGFloat = 52

    var body: some View {
        let center = Color(css: gift.accent) ?? Color(hex: 0x1c1c26)
        let edge = Color(css: gift.backdropEdge) ?? Color(hex: 0x08080a)
        GeometryReader { proxy in
            ZStack {
                RadialGradient(colors: [gift.isUpgraded ? center : Color(hex: 0x2a2833), gift.isUpgraded ? edge : Color(hex: 0x141318)],
                               center: UnitPoint(x: 0.5, y: 0.36), startRadius: 0, endRadius: max(proxy.size.width, proxy.size.height) * 0.75)
                if let url = GiftArtwork.symbol(design: gift.design, symbol: gift.symbolName) {
                    AsyncImage(url: url, scale: 64 / tile) { phase in
                        if let image = phase.image {
                            image.renderingMode(.template).resizable(resizingMode: .tile)
                                .foregroundStyle(Color(css: gift.patternColor) ?? .white)
                                .opacity(0.22)
                        }
                    }
                }
            }
        }
    }
}

/// A gift as the website draws it (gift-art.tsx): the backdrop, then the model's sticker inset by
/// 12%, with sparkles on epic and legendary collectibles. `bare` is the sticker alone, for marks
/// beside a name or over a cover.
struct GiftArt: View {
    let gift: GiftSummary
    var size: CGFloat
    var bare = false
    var fill = false

    var body: some View {
        let inset = bare ? 0 : size * 0.12
        let emoji = GiftArtwork.regular[gift.design]
        ZStack {
            if !bare { GiftBackdrop(gift: gift, tile: max(16, size / 4.5)) }
            Group {
                if let emoji {
                    Text(emoji).font(.system(size: size * 0.6))
                } else if let url = GiftArtwork.sticker(design: gift.design, model: gift.wornModel, size: size > 128 ? 256 : 128) {
                    AsyncImage(url: url) { phase in
                        if let image = phase.image {
                            image.resizable().scaledToFit()
                        } else if phase.error != nil, let fallback = API.shared.media(gift.imageUrl), fallback != url {
                            AsyncImage(url: fallback) { image in image.resizable().scaledToFit() } placeholder: { placeholder }
                        } else { placeholder }
                    }
                } else {
                    Image(systemName: "gift.fill").resizable().scaledToFit().foregroundStyle(.white.opacity(0.85)).padding(size * 0.18)
                }
            }
            .padding(inset)
            if !bare, gift.isUpgraded, size >= 72 { GiftSparkles(count: sparkleCount, size: size) }
        }
        .frame(width: fill ? nil : size, height: fill ? nil : size)
        .frame(maxWidth: fill ? .infinity : nil, maxHeight: fill ? .infinity : nil)
        .clipped()
        .accessibilityLabel(gift.name ?? "Подарок")
    }

    private var placeholder: some View {
        Image(systemName: "gift.fill").resizable().scaledToFit().padding(size * 0.22)
            .foregroundStyle(Color(css: gift.accent) ?? .pink)
    }

    private var sparkleCount: Int {
        switch gift.rarity ?? "rare" {
        case "epic": 3
        case "legendary", "mythic": 5
        default: 0
        }
    }
}

struct GiftSparkles: View {
    let count: Int
    let size: CGFloat
    private let spots: [(CGFloat, CGFloat, CGFloat)] = [(0.18, 0.24, 5), (0.82, 0.30, 4), (0.26, 0.76, 3.5), (0.78, 0.72, 4.5), (0.50, 0.14, 3)]

    var body: some View {
        GeometryReader { proxy in
            ForEach(0..<min(count, spots.count), id: \.self) { index in
                let spot = spots[index]
                Circle()
                    .fill(RadialGradient(colors: [.white, .white.opacity(0)], center: .center, startRadius: 0, endRadius: spot.2 / 100 * size))
                    .frame(width: spot.2 / 100 * size * 2, height: spot.2 / 100 * size * 2)
                    .position(x: proxy.size.width * spot.0, y: proxy.size.height * spot.1)
            }
        }
        .allowsHitTesting(false)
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
