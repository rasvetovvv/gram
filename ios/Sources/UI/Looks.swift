import SwiftUI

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

    static let fonts = [
        LookOption(slug: "default", label: "Rubik"), LookOption(slug: "literata", label: "Literata"),
        LookOption(slug: "comfortaa", label: "Comfortaa"), LookOption(slug: "pixel", label: "Pixel"),
        LookOption(slug: "unbounded", label: "Unbounded"), LookOption(slug: "caveat", label: "Caveat"),
        LookOption(slug: "stalinist", label: "Stalinist"), LookOption(slug: "wetpaint", label: "Wet Paint")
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
        LookOption(slug: "dashed", label: "Пунктир"), LookOption(slug: "laurel", label: "Лавры")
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
        LookOption(slug: "aurora", label: "Сияние")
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
        LookOption(slug: "aurora", label: "Северное сияние")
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

    /// iOS does not ship the website's faces, so each maps to the closest system lettering.
    static func nameFont(_ slug: String?, size: CGFloat, weight: Font.Weight) -> Font {
        switch slug ?? "default" {
        case "literata": .system(size: size, weight: .semibold, design: .serif)
        case "comfortaa": .system(size: size, weight: .bold, design: .rounded)
        case "pixel": .system(size: size * 0.95, weight: .semibold, design: .monospaced)
        case "unbounded": .system(size: size * 0.92, weight: .heavy).width(.expanded)
        case "caveat": .custom("Noteworthy-Bold", size: size * 1.12)
        case "stalinist": .system(size: size * 0.82, weight: .black).width(.expanded)
        case "wetpaint": .custom("MarkerFelt-Wide", size: size)
        default: .system(size: size, weight: weight)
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
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let theme = Looks.theme(color)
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

/// The avatar with its ring, as `data-ring` draws it on the website.
struct RingedAvatar: View {
    let url: String?
    let name: String
    var size: CGFloat = 104
    var ring: String?
    var color: String?
    var online = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let theme = Looks.theme(color)
        let accent = theme.isDefault ? Theme.accent : theme.accent
        ZStack {
            switch ring ?? "none" {
            case "spin":
                TimelineView(.animation(minimumInterval: 1 / 30, paused: reduceMotion)) { timeline in
                    let angle = timeline.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 4) / 4 * 360
                    Circle().stroke(AngularGradient(colors: [accent, accent.opacity(0), accent], center: .center), lineWidth: 4)
                        .rotationEffect(.degrees(angle))
                }
            case "rainbow":
                Circle().stroke(AngularGradient(colors: Looks.rainbow, center: .center), lineWidth: 4)
            case "gold":
                Circle().stroke(AngularGradient(colors: Looks.goldStops, center: .center), lineWidth: 4)
                    .shadow(color: Color(hex: 0xffd24b).opacity(0.5), radius: 6)
            case "neon":
                Circle().stroke(accent, lineWidth: 3).shadow(color: accent, radius: 8).shadow(color: accent, radius: 2)
            case "double":
                Circle().stroke(accent, lineWidth: 2)
                Circle().stroke(accent.opacity(0.6), lineWidth: 2).padding(-6)
            case "dashed":
                Circle().stroke(accent, style: StrokeStyle(lineWidth: 3, lineCap: .round, dash: [7, 6]))
            case "laurel":
                HStack(spacing: size * 0.62) {
                    Image(systemName: "laurel.leading")
                    Image(systemName: "laurel.trailing")
                }
                .font(.system(size: size * 0.62))
                .foregroundStyle(LinearGradient(colors: Looks.goldStops, startPoint: .top, endPoint: .bottom))
            default:
                EmptyView()
            }
            AvatarView(url: url, name: name, size: size, online: online)
                .padding(ring == nil || ring == "none" ? 0 : 5)
        }
        .frame(width: size + (ring == nil || ring == "none" ? 0 : 10), height: size + (ring == nil || ring == "none" ? 0 : 10))
    }
}

/// The profile card's frame (`data-frame`), drawn around the cover and identity together.
struct CardFrame: ViewModifier {
    let slug: String?
    var radius: CGFloat = 26

    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
        content
            .clipShape(shape)
            .overlay {
                switch slug ?? "none" {
                case "baguette":
                    shape.strokeBorder(LinearGradient(colors: [Color(hex: 0xc9a66b), Color(hex: 0x7a5a2b), Color(hex: 0xe8cf98)], startPoint: .topLeading, endPoint: .bottomTrailing), lineWidth: 7)
                        .overlay(shape.inset(by: 8).strokeBorder(Color(hex: 0xe8cf98).opacity(0.6), lineWidth: 1))
                case "vine":
                    shape.strokeBorder(LinearGradient(colors: [Color(hex: 0x5fd97a), Color(hex: 0x1f7a3f)], startPoint: .top, endPoint: .bottom), style: StrokeStyle(lineWidth: 3, dash: [14, 5]))
                        .overlay(alignment: .topLeading) { corner("leaf.fill", Color(hex: 0x5fd97a)) }
                        .overlay(alignment: .bottomTrailing) { corner("leaf.fill", Color(hex: 0x5fd97a)).rotationEffect(.degrees(180)) }
                case "frost", "winter":
                    shape.strokeBorder(LinearGradient(colors: [.white, Color(hex: 0x9fd4ff), .white], startPoint: .topLeading, endPoint: .bottomTrailing), lineWidth: 3)
                        .shadow(color: Color(hex: 0x9fd4ff).opacity(0.7), radius: 8)
                        .overlay(alignment: .topTrailing) { corner("snowflake", .white) }
                        .overlay(alignment: .bottomLeading) { corner("snowflake", Color(hex: 0x9fd4ff)) }
                case "circuit":
                    shape.strokeBorder(Color(hex: 0x33ccb8), style: StrokeStyle(lineWidth: 2, dash: [18, 4, 2, 4]))
                        .shadow(color: Color(hex: 0x33ccb8).opacity(0.6), radius: 4)
                case "pixel":
                    shape.strokeBorder(Color(hex: 0xff58a6), style: StrokeStyle(lineWidth: 5, dash: [5, 5]))
                case "neon":
                    shape.strokeBorder(LinearGradient(colors: [Color(hex: 0xff58a6), Color(hex: 0x7df9ff)], startPoint: .topLeading, endPoint: .bottomTrailing), lineWidth: 3)
                        .shadow(color: Color(hex: 0xff58a6), radius: 10)
                case "blueprint":
                    shape.strokeBorder(Color.white.opacity(0.85), style: StrokeStyle(lineWidth: 1.5, dash: [6, 3]))
                        .background(GridPattern(step: 14, color: Color.white.opacity(0.07)).clipShape(shape))
                case "gold":
                    shape.strokeBorder(AngularGradient(colors: Looks.goldStops, center: .center), lineWidth: 4)
                        .shadow(color: Color(hex: 0xffd24b).opacity(0.45), radius: 8)
                default:
                    EmptyView()
                }
            }
    }

    private func corner(_ symbol: String, _ color: Color) -> some View {
        Image(systemName: symbol).font(.system(size: 18, weight: .bold)).foregroundStyle(color).padding(6)
    }
}

/// The card's texture (`data-pattern`), laid over the cover.
struct CardPattern: View {
    let slug: String?
    var tint: Color = .white

    var body: some View {
        switch slug ?? "none" {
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
