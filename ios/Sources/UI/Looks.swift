import SwiftUI
import UIKit

/// The looks a GRAM profile can wear, with the same slugs the website stores
/// (web/src/lib/profile-color.ts, profile-looks.ts, components/profile/profile-effects.tsx).
struct LookOption: Identifiable, Hashable {
    let slug: String
    let label: String
    var id: String { slug }
}

struct ProfileTheme {
    let slug: String
    let label: String
    let from: Color
    let to: Color
    let accent: Color
    var isDefault: Bool { slug == "default" }
}

enum Looks {
    static let themes: [ProfileTheme] = [
        ProfileTheme(slug: "default", label: "Обычный", from: .white, to: .white, accent: Color(hex: 0xe7e9ea)),
        ProfileTheme(slug: "platinum", label: "Платина", from: Color(hex: 0xd1d5db), to: Color(hex: 0xa1a7b3), accent: Color(hex: 0xa1a7b3)),
        ProfileTheme(slug: "champagne", label: "Шампань", from: Color(hex: 0xf0e2be), to: Color(hex: 0xd8c9a3), accent: Color(hex: 0xd8c9a3)),
        ProfileTheme(slug: "ice_blue", label: "Лёд", from: Color(hex: 0x9fd4ff), to: Color(hex: 0x4aa8ff), accent: Color(hex: 0x4aa8ff)),
        ProfileTheme(slug: "blue", label: "Синий", from: Color(hex: 0x8fa2ff), to: Color(hex: 0x4a63ff), accent: Color(hex: 0x4a63ff)),
        ProfileTheme(slug: "violet", label: "Фиолетовый", from: Color(hex: 0xd3c2ff), to: Color(hex: 0xa984ff), accent: Color(hex: 0xa984ff)),
        ProfileTheme(slug: "cyan", label: "Бирюзовый", from: Color(hex: 0x8ce8db), to: Color(hex: 0x33ccb8), accent: Color(hex: 0x33ccb8)),
        ProfileTheme(slug: "emerald", label: "Изумруд", from: Color(hex: 0xa7ebb5), to: Color(hex: 0x5fd97a), accent: Color(hex: 0x5fd97a)),
        ProfileTheme(slug: "pink", label: "Розовый", from: Color(hex: 0xff9dcb), to: Color(hex: 0xff58a6), accent: Color(hex: 0xff58a6)),
        ProfileTheme(slug: "orange", label: "Оранжевый", from: Color(hex: 0xffc184), to: Color(hex: 0xff9430), accent: Color(hex: 0xff9430)),
        ProfileTheme(slug: "gold", label: "Золото", from: Color(hex: 0xffe89c), to: Color(hex: 0xffd24b), accent: Color(hex: 0xffd24b)),
        ProfileTheme(slug: "red", label: "Красный", from: Color(hex: 0xff97a3), to: Color(hex: 0xff5468), accent: Color(hex: 0xff5468))
    ]

    static func theme(_ slug: String?) -> ProfileTheme {
        let key = (slug ?? "").lowercased()
        return themes.first { $0.slug == key } ?? themes[0]
    }

    static func profile(_ user: User?) -> ProfileTheme {
        custom(user?.themeFrom, user?.themeTo) ?? theme(user?.profileColor)
    }

    static func custom(_ start: String?, _ end: String?) -> ProfileTheme? {
        guard let from = Color(css: start), let to = Color(css: end) else { return nil }
        return ProfileTheme(slug: "custom", label: "Свой градиент", from: from, to: to, accent: to)
    }

    static let decorations = [
        LookOption(slug: "none", label: "Нет"), LookOption(slug: "sakura_wreath", label: "Сакура"),
        LookOption(slug: "flame", label: "Пламя"), LookOption(slug: "storm", label: "Гроза"),
        LookOption(slug: "crown", label: "Корона"), LookOption(slug: "orbit", label: "Орбита"),
        LookOption(slug: "hearts", label: "Сердца"), LookOption(slug: "cat_ears", label: "Ушки")
    ]
    static let fonts = [
        LookOption(slug: "default", label: "Rubik"), LookOption(slug: "literata", label: "Literata"),
        LookOption(slug: "comfortaa", label: "Comfortaa"), LookOption(slug: "pixel", label: "Pixel"),
        LookOption(slug: "unbounded", label: "Unbounded"), LookOption(slug: "caveat", label: "Caveat"),
        LookOption(slug: "stalinist", label: "Stalinist"), LookOption(slug: "wetpaint", label: "Wet Paint"),
        LookOption(slug: "onest", label: "Onest"),
        LookOption(slug: "golos", label: "Golos"),
        LookOption(slug: "geologica", label: "Geologica"),
        LookOption(slug: "manrope", label: "Manrope"),
        LookOption(slug: "montserrat_alt", label: "Montserrat Alt"),
        LookOption(slug: "cormorant", label: "Cormorant"),
        LookOption(slug: "playfair", label: "Playfair"),
        LookOption(slug: "yeseva", label: "Yeseva One"),
        LookOption(slug: "russo", label: "Russo One"),
        LookOption(slug: "oswald", label: "Oswald"),
        LookOption(slug: "poiret", label: "Poiret One"),
        LookOption(slug: "lobster", label: "Lobster"),
        LookOption(slug: "marck", label: "Marck Script"),
        LookOption(slug: "bad_script", label: "Bad Script")
    ]
    static let effects = [
        LookOption(slug: "none", label: "Нет"), LookOption(slug: "glow", label: "Свечение"),
        LookOption(slug: "shimmer", label: "Блеск"), LookOption(slug: "flow", label: "Перелив"),
        LookOption(slug: "rainbow", label: "Радуга"), LookOption(slug: "gold", label: "Золото"),
        LookOption(slug: "neon", label: "Неон")
    ]
    static let rings = [
        LookOption(slug: "none", label: "Классика"), LookOption(slug: "spin", label: "Орбита"),
        LookOption(slug: "rainbow", label: "Радуга"), LookOption(slug: "gold", label: "Золото"),
        LookOption(slug: "neon", label: "Неон"), LookOption(slug: "double", label: "Двойное"),
        LookOption(slug: "dashed", label: "Пунктир"), LookOption(slug: "laurel", label: "Лавры"),
        LookOption(slug: "bezel", label: "Ободок"), LookOption(slug: "segments", label: "Сегменты"),
        LookOption(slug: "comet", label: "Комета"), LookOption(slug: "viewfinder", label: "Видоискатель"),
        LookOption(slug: "dotted", label: "Точки"), LookOption(slug: "aurora", label: "Сияние"),
        LookOption(slug: "nitro", label: "Нитро"), LookOption(slug: "chrome", label: "Хром"),
        LookOption(slug: "pixel_pulse", label: "Пиксели")
    ]
    static let frames = [
        LookOption(slug: "none", label: "Без рамки"), LookOption(slug: "baguette", label: "Багет"),
        LookOption(slug: "vine", label: "Лоза"), LookOption(slug: "frost", label: "Иней"),
        LookOption(slug: "circuit", label: "Схема"), LookOption(slug: "pixel", label: "Пиксели"),
        LookOption(slug: "neon", label: "Неон"), LookOption(slug: "blueprint", label: "Чертёж"),
        LookOption(slug: "gold", label: "Золото"), LookOption(slug: "winter", label: "Зима")
    ]
    static let patterns = [
        LookOption(slug: "none", label: "Гладкий"), LookOption(slug: "grid", label: "Сетка"),
        LookOption(slug: "dots", label: "Точки"), LookOption(slug: "flow", label: "Волны"),
        LookOption(slug: "aurora", label: "Сияние"), LookOption(slug: "plate", label: "Пластина")
    ]
    static let plates = [
        LookOption(slug: "none", label: "Нет"), LookOption(slug: "line", label: "Линия"),
        LookOption(slug: "plate", label: "Плашка"), LookOption(slug: "engraved", label: "Гравировка")
    ]
    static let layouts = [
        LookOption(slug: "classic", label: "Классика"), LookOption(slug: "card", label: "Unixgram"),
        LookOption(slug: "centered", label: "По центру"), LookOption(slug: "telegram", label: "Telegram"),
        LookOption(slug: "discord", label: "Discord"), LookOption(slug: "steam", label: "Steam")
    ]
    static let iconStyles = [
        LookOption(slug: "color", label: "Цветные"), LookOption(slug: "accent", label: "Ваш цвет"),
        LookOption(slug: "tinted", label: "Тонированные"), LookOption(slug: "outline", label: "Контур"),
        LookOption(slug: "mono", label: "Монохром"), LookOption(slug: "plain", label: "Без плиток")
    ]
    static let tints = [
        LookOption(slug: "none", label: "Нет"), LookOption(slug: "strip", label: "Полоса сверху"),
        LookOption(slug: "card", label: "Вся карточка")
    ]
    static let ambient = [
        LookOption(slug: "none", label: "Нет"), LookOption(slug: "snow", label: "Снег"),
        LookOption(slug: "rain", label: "Гроза"), LookOption(slug: "stars", label: "Звёздное небо"),
        LookOption(slug: "fireflies", label: "Светлячки"), LookOption(slug: "embers", label: "Угольки"),
        LookOption(slug: "sakura", label: "Сакура"), LookOption(slug: "hearts", label: "Сердечки"),
        LookOption(slug: "confetti", label: "Конфетти"), LookOption(slug: "bubbles", label: "Пузыри"),
        LookOption(slug: "aurora", label: "Северное сияние"),
        LookOption(slug: "ripple", label: "Круги"), LookOption(slug: "sweep", label: "Луч"),
        LookOption(slug: "sparkle", label: "Искры"), LookOption(slug: "blueprint", label: "Чертёж")
    ]
    static let trails = [
        LookOption(slug: "none", label: "Нет"), LookOption(slug: "petals", label: "Лепестки"),
        LookOption(slug: "hearts", label: "Сердечки"), LookOption(slug: "sparks", label: "Искры"),
        LookOption(slug: "confetti", label: "Конфетти"), LookOption(slug: "snow", label: "Снежинки"),
        LookOption(slug: "bubbles", label: "Пузыри"), LookOption(slug: "stars", label: "Звёзды")
    ]
    static let levelColors: [(slug: String, from: Color, to: Color, ink: Color)] = [
        ("violet", Color(hex: 0x8f7dff), Color(hex: 0x5b4bc9), .white), ("white", .white, Color(hex: 0xd9dbe3), Color(hex: 0x111114)),
        ("red", Color(hex: 0xff7a7a), Color(hex: 0xe0303f), .white), ("orange", Color(hex: 0xffb15c), Color(hex: 0xf2741a), .white),
        ("yellow", Color(hex: 0xffe46b), Color(hex: 0xf5c518), Color(hex: 0x2a2000)), ("green", Color(hex: 0x6ee69a), Color(hex: 0x22a75a), .white),
        ("teal", Color(hex: 0x6fe3d7), Color(hex: 0x1fa99a), .white), ("blue", Color(hex: 0x6fb6ff), Color(hex: 0x2468e8), .white),
        ("pink", Color(hex: 0xff8ac4), Color(hex: 0xe2367f), .white), ("gray", Color(hex: 0xa3a7b2), Color(hex: 0x5d616c), .white),
        ("gold", Color(hex: 0xfff1a8), Color(hex: 0xd79a12), Color(hex: 0x2a1a00))
    ]

    static func levelColor(_ slug: String?) -> (slug: String, from: Color, to: Color, ink: Color) {
        levelColors.first { $0.slug == slug } ?? levelColors[0]
    }

    /// The website's own face when the build carried it (tools/make-name-fonts.py), at the size
    /// the website sets it (Caveat 1.2em, Stalinist 0.8em); otherwise the closest system face.
    static func nameFont(_ slug: String?, size: CGFloat, weight: Font.Weight) -> Font {
        let key = slug ?? "default"
        if key != "default", UIFont(name: "GRAMName-\(key)", size: size) != nil {
            let scale: CGFloat = key == "caveat" ? 1.2 : key == "stalinist" ? 0.8 : 1
            return .custom("GRAMName-\(key)", fixedSize: size * scale)
        }
        if key == "default" { return .gram(size, weight) }
        return switch key {
        case "literata": .system(size: size, weight: .semibold, design: .serif)
        case "comfortaa": .system(size: size, weight: .bold, design: .rounded)
        case "pixel": .system(size: size * 0.95, weight: .semibold, design: .monospaced)
        case "unbounded": .system(size: size * 0.92, weight: .heavy).width(.expanded)
        case "caveat": .custom("Noteworthy-Bold", size: size * 1.12)
        case "stalinist": .system(size: size * 0.82, weight: .black).width(.expanded)
        case "wetpaint": .custom("MarkerFelt-Wide", size: size)
        default: .gram(size, weight)
        }
    }

    static let rainbow: [Color] = [Color(hex: 0xff5468), Color(hex: 0xff9430), Color(hex: 0xffd24b), Color(hex: 0x5fd97a), Color(hex: 0x4aa8ff), Color(hex: 0xa984ff), Color(hex: 0xff5468)]
    static let goldStops: [Color] = [Color(hex: 0xfff1a8), Color(hex: 0xffd24b), Color(hex: 0xd79a12), Color(hex: 0xfff1a8)]
}

/// A display name in its owner's colour, face and effect, as `nickStyle` draws it on the website.
struct StyledName: View {
    let text: String
    var color: String?
    var font: String?
    var effect: String?
    var size: CGFloat = 16
    var weight: Font.Weight = .semibold
    var overrideTheme: ProfileTheme?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let theme = overrideTheme ?? Looks.theme(color)
        let kind = effect ?? "none"
        let animated = !reduceMotion && ["shimmer", "flow", "rainbow", "gold"].contains(kind)
        let label = Text(text).font(Looks.nameFont(font, size: size, weight: weight)).lineLimit(1)
        Group {
            if animated {
                TimelineView(.animation(minimumInterval: 1 / 30)) { timeline in
                    let phase = timeline.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 2.6) / 2.6
                    label.foregroundStyle(fill(kind: kind, theme: theme, phase: phase))
                }
            } else {
                label.foregroundStyle(fill(kind: kind, theme: theme, phase: 0))
            }
        }
        .shadow(color: glow(kind: kind, theme: theme), radius: kind == "neon" ? 7 : 6)
        .shadow(color: kind == "neon" ? glow(kind: kind, theme: theme) : .clear, radius: 2)
    }

    private func fill(kind: String, theme: ProfileTheme, phase: Double) -> AnyShapeStyle {
        let shift = CGFloat(phase * 2 - 1)
        switch kind {
        case "rainbow":
            return AnyShapeStyle(LinearGradient(colors: Looks.rainbow, startPoint: UnitPoint(x: shift - 0.5, y: 0.5), endPoint: UnitPoint(x: shift + 1.5, y: 0.5)))
        case "gold":
            return AnyShapeStyle(LinearGradient(colors: Looks.goldStops, startPoint: UnitPoint(x: shift - 0.5, y: 0.5), endPoint: UnitPoint(x: shift + 1.5, y: 0.5)))
        case "shimmer":
            let base = theme.isDefault ? Color.white.opacity(0.78) : theme.to
            return AnyShapeStyle(LinearGradient(stops: [
                .init(color: base, location: 0), .init(color: base, location: 0.38),
                .init(color: .white, location: 0.5), .init(color: base, location: 0.62), .init(color: base, location: 1)
            ], startPoint: UnitPoint(x: shift * 1.5 - 0.5, y: 0.5), endPoint: UnitPoint(x: shift * 1.5 + 1.5, y: 0.5)))
        case "flow":
            let a = theme.isDefault ? Color(hex: 0xa984ff) : theme.from
            let b = theme.isDefault ? Color(hex: 0x4aa8ff) : theme.to
            return AnyShapeStyle(LinearGradient(colors: [a, b, a, b], startPoint: UnitPoint(x: shift - 1, y: 0.5), endPoint: UnitPoint(x: shift + 2, y: 0.5)))
        case "neon":
            return AnyShapeStyle(theme.isDefault ? Color(hex: 0x7df9ff) : theme.from)
        default:
            if theme.isDefault { return AnyShapeStyle(Color.white) }
            return AnyShapeStyle(LinearGradient(colors: [theme.from, theme.to], startPoint: .leading, endPoint: .trailing))
        }
    }

    private func glow(kind: String, theme: ProfileTheme) -> Color {
        switch kind {
        case "glow": return (theme.isDefault ? Color.white : theme.to).opacity(0.55)
        case "neon": return (theme.isDefault ? Color(hex: 0x7df9ff) : theme.to).opacity(0.9)
        case "gold": return Color(hex: 0xffd24b).opacity(0.35)
        default: return theme.isDefault ? .clear : theme.to.opacity(0.32)
        }
    }
}

/// The avatar with its ring. The website's rainbow, gold and laurel rings are the Android app's
/// season frames (frame_s0_*.webp, untinted, 1.364 x the avatar); dashed and double are its
/// studio frames (studio_*.webp, tinted with the profile colour, 1.2108 x the avatar); orbit and
/// neon are drawn, as Android draws them.
struct RingedAvatar: View {
    let url: String?
    let name: String
    var size: CGFloat = 104
    var ring: String?
    var color: String?
    var online = false
    var decoration: String?
    var customAccent: Color?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let theme = Looks.theme(color)
        let accent = customAccent ?? (theme.isDefault ? Theme.accent : theme.accent)
        let kind = ring ?? "none"
        AvatarView(url: url, name: name, size: size)
            .frame(width: size, height: size)
            .overlay {
                switch kind {
                case "rainbow", "gold", "laurel":
                    if let art = GramAssets.cosmetic("frame_s0_\(kind)") {
                        Image(uiImage: art).resizable().scaledToFit().frame(width: size * 1.364, height: size * 1.364)
                            .allowsHitTesting(false)
                    }
                case "aurora", "chrome", "nitro":
                    let colors: [Color] = kind == "chrome" ? [.white, .gray, .white, .black, .white] :
                        (kind == "aurora" ? [.cyan, .purple, .mint, .blue, .cyan] : [.purple, .pink, .orange, .purple])
                    Circle().stroke(AngularGradient(colors: colors, center: .center), lineWidth: max(2, size * 0.045))
                        .frame(width: size * 1.1, height: size * 1.1)
                        .shadow(color: colors[0].opacity(0.55), radius: size * 0.06)
                case "pixel_pulse":
                    Circle().stroke(accent, style: StrokeStyle(lineWidth: size * 0.054, dash: [size * 0.095, size * 0.04]))
                        .frame(width: size * 1.12, height: size * 1.12)
                        .shadow(color: accent, radius: size * 0.055)
                case "dashed", "double", "bezel", "segments", "comet", "viewfinder", "dotted":
                    if let art = GramAssets.cosmetic("studio_" + (kind == "double" ? "double_line" : kind)) {
                        Image(uiImage: art.withRenderingMode(.alwaysTemplate)).resizable().scaledToFit()
                            .foregroundStyle(accent)
                            .frame(width: size * 1.2108, height: size * 1.2108)
                            .allowsHitTesting(false)
                    }
                case "spin":
                    TimelineView(.animation(minimumInterval: 1 / 30, paused: reduceMotion)) { timeline in
                        let angle = timeline.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 4) / 4 * 360
                        ZStack {
                            Circle().stroke(accent.opacity(0.25), lineWidth: max(2, size * 0.03))
                            Circle().trim(from: 0, to: 0.28)
                                .stroke(AngularGradient(colors: [accent.opacity(0), accent], center: .center, startAngle: .degrees(0), endAngle: .degrees(100)), style: StrokeStyle(lineWidth: max(2.5, size * 0.04), lineCap: .round))
                            Circle().fill(.white).frame(width: max(5, size * 0.07)).offset(y: -size * 0.58)
                                .shadow(color: accent, radius: 4)
                        }
                        .frame(width: size * 1.16, height: size * 1.16)
                        .rotationEffect(.degrees(angle))
                    }
                    .allowsHitTesting(false)
                case "neon":
                    Circle().stroke(accent, lineWidth: max(2, size * 0.028))
                        .frame(width: size * 1.1, height: size * 1.1)
                        .shadow(color: accent.opacity(0.9), radius: size * 0.08)
                        .shadow(color: accent.opacity(0.6), radius: size * 0.03)
                        .allowsHitTesting(false)
                default:
                    EmptyView()
                }
            }
            .overlay {
                if let slug = decoration, slug != "none", Looks.decorations.contains(where: { $0.slug == slug }),
                   let image = GramAssets.cosmetic("deco_" + slug) {
                    Image(uiImage: image).resizable().scaledToFit().frame(width: size * 1.42, height: size * 1.42)
                        .allowsHitTesting(false).accessibilityHidden(true)
                }
            }
            .overlay(alignment: .bottomTrailing) {
                if online {
                    Circle().fill(Theme.online)
                        .frame(width: size * 0.19, height: size * 0.19)
                        .overlay(Circle().stroke(Theme.canvas, lineWidth: 3))
                        .offset(x: -size * 0.035, y: -size * 0.035)
                        .accessibilityHidden(true)
                }
            }
    }
}

/// The profile card's frame, as the Android app draws it (ci/x2.e): a border in the frame's
/// colours and the frame's corner art (cosmetics/cardframe_<frame>_corner.webp) in each corner,
/// mirrored, with a crest on the top edge for the frames that have one.
struct CardFrame: ViewModifier {
    let slug: String?
    var radius: CGFloat = 24
    var corner: CGFloat = 38

    /// The website's frames by the Android art that draws them (the adapter's mapping).
    private var art: String? {
        switch slug ?? "none" {
        case "baguette": "gilded"
        case "winter": "frost"
        case "vine", "frost", "circuit", "pixel", "neon", "gold", "blueprint": slug
        default: nil
        }
    }

    private var border: [Color] {
        switch art ?? "" {
        case "gilded", "gold": [Color(hex: 0x8a5e10), Color(hex: 0xf6dc8f), Color(hex: 0xb9852a), Color(hex: 0xfff1c2), Color(hex: 0x8a5e10), Color(hex: 0xd9a93a)]
        case "vine": [Color(hex: 0x5f9a52), Color(hex: 0x2f5a2c), Color(hex: 0x5f9a52)]
        case "frost": [Color(hex: 0xdcf4ff).opacity(0.95), Color(hex: 0x8cc8eb).opacity(0.5), Color(hex: 0xdcf4ff).opacity(0.85)]
        case "circuit": [Color(hex: 0x2fd27a).opacity(0.7), Color(hex: 0x2fd27a).opacity(0.45)]
        case "neon": [Color(hex: 0xff58a6), Color(hex: 0x7df9ff), Color(hex: 0xff58a6)]
        case "pixel", "blueprint": [Color(hex: 0xf7f7f7), Color(hex: 0xf7f7f7)]
        default: [.clear]
        }
    }

    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
        content
            .clipShape(shape)
            .overlay {
                if let art {
                    ZStack {
                        shape.strokeBorder(LinearGradient(colors: border, startPoint: .topLeading, endPoint: .bottomTrailing), lineWidth: art == "pixel" || art == "blueprint" ? 1.5 : 2.5)
                            .shadow(color: art == "neon" ? Color(hex: 0xff58a6).opacity(0.8) : art == "frost" ? Color(hex: 0x8cc8eb).opacity(0.5) : .clear, radius: 6)
                        if let image = GramAssets.cosmetic("cardframe_\(art)_corner") {
                            cornerArt(image, x: 1, y: 1, alignment: .topLeading)
                            cornerArt(image, x: -1, y: 1, alignment: .topTrailing)
                            cornerArt(image, x: 1, y: -1, alignment: .bottomLeading)
                            cornerArt(image, x: -1, y: -1, alignment: .bottomTrailing)
                        }
                        if let crest = GramAssets.cosmetic("cardframe_\(art)_crest") {
                            Image(uiImage: crest).resizable().scaledToFit().frame(width: corner * 1.7)
                                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                                .offset(y: -corner * 0.34)
                        }
                    }
                    .allowsHitTesting(false)
                }
            }
            .padding(.top, art != nil && GramAssets.cosmetic("cardframe_\(art ?? "")_crest") != nil ? corner * 0.34 : 0)
    }

    private func cornerArt(_ image: UIImage, x: CGFloat, y: CGFloat, alignment: Alignment) -> some View {
        Image(uiImage: image).resizable().scaledToFit()
            .frame(width: corner, height: corner)
            .scaleEffect(x: x, y: y)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: alignment)
    }
}

/// The card's texture (`data-pattern`), laid over the cover.
struct CardPattern: View {
    let slug: String?
    var tint: Color = .white

    var body: some View {
        switch slug ?? "none" {
        case "plate":
            LinearGradient(colors: [.white.opacity(0.19), .clear, .white.opacity(0.12), .clear],
                           startPoint: .topLeading, endPoint: .bottomTrailing)
        case "grid": GridPattern(step: 18, color: tint.opacity(0.12))
        case "dots":
            Canvas { context, size in
                for x in stride(from: 6.0, to: size.width, by: 14) {
                    for y in stride(from: 6.0, to: size.height, by: 14) {
                        context.fill(Path(ellipseIn: CGRect(x: x, y: y, width: 2.4, height: 2.4)), with: .color(tint.opacity(0.18)))
                    }
                }
            }
        case "flow":
            Canvas { context, size in
                for row in stride(from: 0.0, to: size.height + 20, by: 16) {
                    var path = Path()
                    path.move(to: CGPoint(x: 0, y: row))
                    for x in stride(from: 0.0, through: size.width, by: 8) {
                        path.addLine(to: CGPoint(x: x, y: row + sin(x / 26 + row / 40) * 5))
                    }
                    context.stroke(path, with: .color(tint.opacity(0.12)), lineWidth: 1)
                }
            }
        case "aurora":
            ZStack {
                RadialGradient(colors: [Color(hex: 0x5fd97a).opacity(0.45), .clear], center: UnitPoint(x: 0.2, y: 0.3), startRadius: 0, endRadius: 180)
                RadialGradient(colors: [Color(hex: 0xa984ff).opacity(0.45), .clear], center: UnitPoint(x: 0.8, y: 0.2), startRadius: 0, endRadius: 200)
                RadialGradient(colors: [Color(hex: 0x33ccb8).opacity(0.35), .clear], center: UnitPoint(x: 0.5, y: 0.9), startRadius: 0, endRadius: 200)
            }
        default: EmptyView()
        }
    }
}

struct GridPattern: View {
    var step: CGFloat
    var color: Color
    var body: some View {
        Canvas { context, size in
            var path = Path()
            for x in stride(from: 0, through: size.width, by: step) {
                path.move(to: CGPoint(x: x, y: 0)); path.addLine(to: CGPoint(x: x, y: size.height))
            }
            for y in stride(from: 0, through: size.height, by: step) {
                path.move(to: CGPoint(x: 0, y: y)); path.addLine(to: CGPoint(x: size.width, y: y))
            }
            context.stroke(path, with: .color(color), lineWidth: 0.6)
        }
    }
}

/// The level shield (`rating_level`), in the owner's chosen level colour.
struct LevelShield: View {
    let level: Int
    var color: String?
    var body: some View {
        let look = Looks.levelColor(color)
        ZStack {
            Image(systemName: "shield.fill").font(.system(size: 24))
                .foregroundStyle(LinearGradient(colors: [look.from, look.to], startPoint: .top, endPoint: .bottom))
            Text("\(level)").font(.system(size: 11, weight: .black)).foregroundStyle(look.ink).offset(y: -1)
        }
        .accessibilityLabel("Уровень \(level)")
    }
}

/// The owner's weather over their page (`profile_effect`), as particles over the profile.
struct AmbientEffect: View {
    let kind: String?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        if let kind, kind != "none", !kind.isEmpty, !reduceMotion {
            TimelineView(.animation(minimumInterval: 1 / 30)) { timeline in
                Canvas { context, size in
                    draw(kind, in: &context, size: size, time: timeline.date.timeIntervalSinceReferenceDate)
                }
            }
            .allowsHitTesting(false)
            .accessibilityHidden(true)
        }
    }

    private func random(_ index: Int, _ salt: Double) -> Double {
        let value = sin(Double(index) * 12.9898 + salt * 78.233) * 43758.5453
        return value - floor(value)
    }

    private func draw(_ kind: String, in context: inout GraphicsContext, size: CGSize, time: Double) {
        let width = Double(size.width), height = Double(size.height)
        switch kind {
        case "ripple":
            for i in 0..<4 {
                let t = (time * 0.22 + Double(i) / 4).truncatingRemainder(dividingBy: 1)
                let r = t * max(width, height) * 0.8
                let bounds = CGRect(x: width / 2 - r, y: height / 3 - r, width: r * 2, height: r * 2)
                context.stroke(Path(ellipseIn: bounds), with: .color(.white.opacity((1 - t) * 0.28)), lineWidth: 1.4)
            }
        case "sweep", "blueprint":
            if kind == "blueprint" {
                var grid = Path()
                for x in stride(from: 0.0, through: width, by: 22) {
                    grid.move(to: CGPoint(x: x, y: 0)); grid.addLine(to: CGPoint(x: x, y: height))
                }
                for y in stride(from: 0.0, through: height, by: 22) {
                    grid.move(to: CGPoint(x: 0, y: y)); grid.addLine(to: CGPoint(x: width, y: y))
                }
                context.stroke(grid, with: .color(.cyan.opacity(0.17)), lineWidth: 0.7)
            }
            let x = (time * 0.15).truncatingRemainder(dividingBy: 1) * width * 2 - width / 2
            let color: Color = kind == "blueprint" ? .cyan : .white
            context.fill(Path(CGRect(origin: .zero, size: size)), with: .linearGradient(
                Gradient(colors: [.clear, color.opacity(0.2), .clear]),
                startPoint: CGPoint(x: x - 40, y: 0), endPoint: CGPoint(x: x + 40, y: kind == "sweep" ? 25 : 0)))
        case "sparkle":
            let spark = context.resolve(Text("✦").font(.system(size: 16)).foregroundColor(.white))
            for i in 0..<28 {
                context.opacity = abs(sin(time * 1.4 + random(i, 2) * 6)) * 0.82
                context.draw(spark, at: CGPoint(x: width * random(i, 3), y: height * random(i, 4)))
            }
        case "aurora":
            context.addFilter(.blur(radius: 40))
            let colors = [Color(hex: 0x5fd97a), Color(hex: 0xa984ff), Color(hex: 0x33ccb8)]
            for (index, color) in colors.enumerated() {
                let x = width * (0.5 + 0.35 * sin(time * 0.2 + Double(index) * 2))
                let y = height * (0.15 + 0.1 * Double(index))
                context.fill(Path(ellipseIn: CGRect(x: x - 140, y: y - 60, width: 280, height: 120)), with: .color(color.opacity(0.28)))
            }
        case "stars":
            for index in 0..<60 {
                let alpha = 0.25 + 0.75 * abs(sin(time * (0.6 + random(index, 3)) + random(index, 4) * 6))
                let point = CGPoint(x: random(index, 1) * width, y: random(index, 2) * height * 0.7)
                let dot = 1 + random(index, 5) * 1.8
                context.fill(Path(ellipseIn: CGRect(x: point.x, y: point.y, width: dot, height: dot)), with: .color(.white.opacity(alpha)))
            }
        default:
            let count = kind == "rain" ? 70 : kind == "confetti" ? 45 : 36
            let rises = ["embers", "bubbles", "hearts", "fireflies"].contains(kind)
            let heart = context.resolve(Text("♥").font(.system(size: 13)).foregroundColor(Color(hex: 0xff58a6)))
            for index in 0..<count {
                let speed = (kind == "rain" ? 420 : kind == "fireflies" ? 14 : 38) * (0.6 + random(index, 2))
                let span = height + 40
                var progress = (random(index, 1) * span + time * speed).truncatingRemainder(dividingBy: span)
                if rises { progress = span - progress }
                let sway = kind == "rain" ? 0 : sin(time * (0.8 + random(index, 3)) + Double(index)) * 14
                let x = random(index, 4) * width + sway + (kind == "rain" ? -progress * 0.18 : 0)
                let y = progress - 20
                switch kind {
                case "snow":
                    let r = 1.5 + random(index, 5) * 2.5
                    context.fill(Path(ellipseIn: CGRect(x: x, y: y, width: r * 2, height: r * 2)), with: .color(.white.opacity(0.8)))
                case "rain":
                    var path = Path()
                    path.move(to: CGPoint(x: x, y: y)); path.addLine(to: CGPoint(x: x - 3, y: y + 14))
                    context.stroke(path, with: .color(Color(hex: 0x9fd4ff).opacity(0.5)), lineWidth: 1)
                case "fireflies":
                    let glow = 0.3 + 0.7 * abs(sin(time * 1.4 + Double(index)))
                    context.fill(Path(ellipseIn: CGRect(x: x, y: y, width: 4, height: 4)), with: .color(Color(hex: 0xd9ff7a).opacity(glow)))
                case "embers":
                    context.fill(Path(ellipseIn: CGRect(x: x, y: y, width: 3, height: 3)), with: .color(Color(hex: 0xff9430).opacity(0.85)))
                case "sakura":
                    var petal = context
                    petal.translateBy(x: x, y: y)
                    petal.rotate(by: .radians(time + Double(index)))
                    petal.fill(Path(ellipseIn: CGRect(x: -5, y: -3, width: 10, height: 6)), with: .color(Color(hex: 0xffb7d5).opacity(0.85)))
                case "hearts":
                    context.draw(heart, at: CGPoint(x: x, y: y))
                case "confetti":
                    let colors = [Color(hex: 0xff5468), Color(hex: 0xffd24b), Color(hex: 0x4aa8ff), Color(hex: 0x5fd97a), Color(hex: 0xa984ff)]
                    var piece = context
                    piece.translateBy(x: x, y: y)
                    piece.rotate(by: .radians(time * 3 + Double(index)))
                    piece.fill(Path(CGRect(x: -3, y: -1.5, width: 6, height: 3)), with: .color(colors[index % colors.count]))
                case "bubbles":
                    let r = 4 + random(index, 5) * 8
                    context.stroke(Path(ellipseIn: CGRect(x: x, y: y, width: r, height: r)), with: .color(.white.opacity(0.4)), lineWidth: 1)
                default:
                    break
                }
            }
        }
    }
}
