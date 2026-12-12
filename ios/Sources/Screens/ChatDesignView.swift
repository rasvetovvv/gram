import SwiftUI

/// Device appearance preferences. Account privacy and notification preferences live on the server.
struct ChatDesign: Codable, Equatable {
    static let key = "gram.chat.design.v1"
    var paper = "polar"
    var accent = "sky"
    var font = "default"
    var pointSize = 16.0
    var radius = 18.0
    var pattern = "none"
    var strength = 10.0

    struct Palette: Identifiable {
        let id: String
        let name: String
        let stops: [Color]
        let premium: Bool

        init(_ key: String, _ label: String, _ values: [UInt32], premium: Bool = false) {
            id = key
            name = label
            stops = values.map { Color(hex: $0) }
            self.premium = premium
        }

        var fill: LinearGradient {
            LinearGradient(colors: stops, startPoint: .topLeading, endPoint: .bottomTrailing)
        }
    }

    static let papers: [Palette] = [
        .init("polar", "Сияние", [0x534587, 0x203957, 0x264f36]),
        .init("graphite", "Графит", [0x221b3a, 0x0c0c10, 0x10232b]),
        .init("aurora", "Аврора", [0x7a5cc4, 0x8f5fbd, 0xc86fa8, 0xe08aa0]),
        .init("dusk", "Сумерки", [0x2b3d6b, 0x3f4f86, 0x6a5a9b]),
        .init("forest", "Лес", [0x1d4d3f, 0x2f6b4f, 0x5d8f5a]),
        .init("ink", "Чернила", [0x191a20, 0x25262f]),
        .init("plain", "Без фона", [0, 0]),
        .init("ocean", "Глубина", [0x137187, 0x0a2436, 0x08121d]),
        .init("ember", "Угли", [0x352126, 0x722f1e, 0x110f16]),
        .init("winter", "Зима", [0x43597d, 0x142238, 0x1c1733]),
        .init("copper", "Медь", [0x502726, 0x7a4c35, 0x281b26]),
        .init("orchid", "Орхидея", [0x201731, 0x392256, 0x5b2356]),
        .init("moss", "Мох", [0x20332a, 0x37443b, 0x182321]),
        .init("darkrose", "Роза", [0x663340, 0x301b2b, 0x211422]),
        .init("glacier", "Ледник", [0x395e76, 0x2f4770, 0x142635]),
        .init("indigo", "Индиго", [0x333269, 0x101128]),
        .init("sand", "Дюны", [0x584230, 0x775a44, 0x302327]),
        .init("cobalt", "Кобальт", [0x193e80, 0x273557, 0x141727]),
        .init("smoke", "Дым", [0x40464e, 0x17191e]),
        .init("midnight", "Полночь", [0x214b78, 0x07111e, 0x111a31, 0x241c3b], premium: true),
        .init("neon", "Неон", [0x16b8b1, 0x0c0b18, 0x8c3cff], premium: true),
        .init("constellation", "Созвездие", [0x080d1b, 0x19122e], premium: true)
    ]

    static let colors: [Palette] = [
        .init("sky", "Небо", [0x3f9bf2, 0x2b7fd6]),
        .init("violet", "GRAM", [0x6d5fc4, 0x5142ac]),
        .init("blue", "Синий", [0x2f80ed, 0x195cb6]),
        .init("teal", "Бирюзовый", [0x128779, 0x06665e]),
        .init("green", "Зелёный", [0x178759, 0x106342]),
        .init("rose", "Розовый", [0xc2447c, 0x97235f]),
        .init("orange", "Оранжевый", [0xbd5a09, 0xa14308]),
        .init("purple", "Лиловый", [0x8b5cf6, 0x6434cc]),
        .init("red", "Красный", [0xb73f4b, 0x982e42]),
        .init("amber", "Янтарный", [0x996d22, 0x694815]),
        .init("slate", "Стальной", [0x55687b, 0x3a485d])
    ]
    static let patterns = [
        ("none", "Нет"), ("doodles", "Рисунки"), ("dots", "Точки"), ("stars", "Звёзды"),
        ("orbits", "Орбиты"), ("waves", "Волны"), ("weave", "Плетение"), ("grid", "Сетка"), ("snow", "Снег")
    ]
    static let fonts = [("default", "Inter"), ("system", "Системный"), ("rounded", "Скруглённый"),
                        ("literata", "Literata"), ("comfortaa", "Comfortaa"), ("unbounded", "Unbounded")]

    static func read(_ data: Data, premium: Bool) -> Self {
        var style = (try? JSONDecoder().decode(Self.self, from: data)) ?? Self()
        if style.wallpaper.premium && !premium { style.paper = Self().paper }
        style.pointSize = min(24, max(13, style.pointSize))
        style.radius = min(28, max(4, style.radius))
        style.strength = min(25, max(3, style.strength))
        return style
    }

    var wallpaper: Palette { Self.papers.first { $0.id == paper } ?? Self.papers[0] }
    var outgoing: Palette { Self.colors.first { $0.id == accent } ?? Self.colors[0] }
    var textFont: Font {
        switch font {
        case "system": .system(size: pointSize)
        case "rounded": .system(size: pointSize, design: .rounded)
        default: Looks.nameFont(font, size: pointSize, weight: .regular)
        }
    }
}

struct ChatWallpaperView: View {
    let design: ChatDesign
    var body: some View {
        ZStack {
            if design.paper == "polar" {
                Color(hex: 0x121222)
                RadialGradient(colors: [Color(hex: 0xa984ff).opacity(0.5), .clear], center: UnitPoint(x: 0.15, y: 0.2), startRadius: 0, endRadius: 320)
                RadialGradient(colors: [Theme.accent.opacity(0.45), .clear], center: UnitPoint(x: 0.85, y: 0.35), startRadius: 0, endRadius: 300)
                RadialGradient(colors: [Color(hex: 0x5fd97a).opacity(0.3), .clear], center: UnitPoint(x: 0.4, y: 0.9), startRadius: 0, endRadius: 320)
            } else { design.wallpaper.fill }
            if design.paper == "constellation" { texture("stars").opacity(0.32) }
            if design.pattern != "none" { texture(design.pattern).opacity(design.strength / 100) }
        }.allowsHitTesting(false).accessibilityHidden(true)
    }

    private func texture(_ pattern: String) -> some View {
        Canvas { context, size in
            let spacing: CGFloat = pattern == "dots" ? 19 : 42
            var lines = Path()
            let icons = ["paperplane", "moon.stars", "heart", "flame", "gift", "bubble.left", "sun.max"]
            let art = icons.map { context.resolve(Image(systemName: $0).renderingMode(.template)) }
            for y in 0...Int(size.height / spacing + 1) {
                for x in 0...Int(size.width / spacing + 1) {
                    let p = CGPoint(x: CGFloat(x) * spacing, y: CGFloat(y) * spacing)
                    let rect = CGRect(origin: p, size: CGSize(width: spacing, height: spacing))
                    switch pattern {
                    case "grid": lines.addRect(rect)
                    case "weave":
                        lines.move(to: p)
                        lines.addLine(to: CGPoint(x: rect.midX, y: rect.midY))
                        lines.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
                        lines.addLine(to: CGPoint(x: rect.midX, y: rect.midY + spacing / 4))
                        lines.addLine(to: CGPoint(x: rect.minX, y: rect.minY + spacing / 4))
                    case "waves":
                        lines.move(to: p)
                        lines.addCurve(to: CGPoint(x: rect.maxX, y: p.y),
                                       control1: CGPoint(x: p.x + 11, y: p.y + 18),
                                       control2: CGPoint(x: p.x + 31, y: p.y - 18))
                    case "orbits":
                        lines.addEllipse(in: rect.insetBy(dx: 4, dy: 9))
                        lines.addEllipse(in: rect.insetBy(dx: 9, dy: 4))
                    case "dots": lines.addEllipse(in: CGRect(origin: p, size: CGSize(width: 2, height: 2)))
                    default:
                        let skew = (x + y * 3) % art.count
                        let point = CGPoint(x: p.x + (y % 2 == 0 ? 0 : 20), y: p.y)
                        var image = pattern == "doodles" ? art[skew] : context.resolve(Image(systemName: pattern == "snow" ? "snowflake" : "sparkle"))
                        image.shading = .color(.white)
                        context.draw(image, at: point)
                    }
                }
            }
            context.stroke(lines, with: .color(.white), lineWidth: 1)
        }.clipped()
    }
}

struct ChatDesignView: View {
    @EnvironmentObject private var session: Session
    @AppStorage(ChatDesign.key) private var stored = Data()
    @State private var premiumInfo = false
    @State private var reset = false
    private var premium: Bool { session.me?.isPremium == true }
    private var style: ChatDesign { ChatDesign.read(stored, premium: premium) }

    private func field<T>(_ key: WritableKeyPath<ChatDesign, T>) -> Binding<T> {
        Binding(get: { style[keyPath: key] }, set: { value in
            var updated = style
            updated[keyPath: key] = value
            if let bytes = try? JSONEncoder().encode(updated) { stored = bytes }
        })
    }

    var body: some View {
        VStack(spacing: 0) {
            preview
            Form {
                Section {
                    Picker("Шрифт", selection: field(\.font)) {
                        ForEach(ChatDesign.fonts, id: \.0) { item in Text(item.1).tag(item.0) }
                    }
                    slider("Размер текста", \.pointSize, 13...24)
                    slider("Скругление", \.radius, 4...28)
                }
                Section("Цвет моих сообщений") {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 42), spacing: 8)], spacing: 10) {
                        ForEach(ChatDesign.colors) { item in
                            Button { field(\.accent).wrappedValue = item.id } label: {
                                Circle().fill(item.fill).frame(width: 42, height: 42)
                                    .overlay { if style.accent == item.id { checkmark } }
                            }.buttonStyle(.plain).accessibilityLabel(item.name)
                                .accessibilityAddTraits(style.accent == item.id ? .isSelected : [])
                        }
                    }.padding(.vertical, 4)
                }
                Section("Обои") {
                    ScrollView(.horizontal) {
                        HStack(spacing: 12) {
                            ForEach(ChatDesign.papers) { paper in wallpaperButton(paper) }
                        }
                    }.scrollIndicators(.hidden)
                    Picker("Узор", selection: field(\.pattern)) {
                        ForEach(ChatDesign.patterns, id: \.0) { item in Text(item.1).tag(item.0) }
                    }
                    if style.pattern != "none" { slider("Яркость узора", \.strength, 3...25) }
                }
                Section {
                    Button("Вернуть исходный вид", role: .destructive) { reset = true }.disabled(style == ChatDesign())
                } footer: {
                    Text("Изменения сразу применяются ко всем чатам на этом iPhone. У собеседников оформление останется прежним.")
                }
            }.scrollContentBackground(.hidden)
        }
        .background(Theme.canvas)
        .navigationTitle("Настройки чатов")
        .navigationBarTitleDisplayMode(.inline)
        .confirmationDialog("Сбросить оформление чатов?", isPresented: $reset, titleVisibility: .visible) {
            Button("Сбросить", role: .destructive) { stored = Data() }
        }
        .sheet(isPresented: $premiumInfo) { NavigationStack { PremiumView() }.preferredColorScheme(.dark) }
    }

    private var preview: some View {
        let selected = style
        return VStack(spacing: 8) {
            MessageView(message: Message(id: "in", content: "Поедем к морю?", createdAt: "2026-07-04T08:05:00Z", isMine: false),
                        peerName: nil, design: selected)
            MessageView(message: Message(id: "out", content: "Встречаемся у маяка", createdAt: "2026-07-04T08:06:00Z", isMine: true, read: true),
                        peerName: nil, design: selected)
        }
        .padding(.horizontal, 12).padding(.vertical, 18)
        .frame(maxWidth: .infinity)
        .background { ChatWallpaperView(design: selected) }
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        .padding(.horizontal, 16).padding(.top, 6)
    }

    private func slider(_ title: String, _ key: WritableKeyPath<ChatDesign, Double>, _ range: ClosedRange<Double>) -> some View {
        VStack(spacing: 5) {
            HStack {
                Text(title)
                Spacer()
                Text(String(Int(style[keyPath: key]))).monospacedDigit().foregroundStyle(Theme.muted)
            }
            Slider(value: field(key), in: range, step: 1).accessibilityLabel(title)
                .accessibilityValue(String(Int(style[keyPath: key])))
        }
    }

    private var checkmark: some View {
        Image(systemName: "checkmark").font(.gram(15, .bold)).foregroundStyle(.white).shadow(radius: 2)
    }

    private func wallpaperButton(_ item: ChatDesign.Palette) -> some View {
        let locked = item.premium && !premium
        var sample = style
        sample.paper = item.id
        sample.pattern = "none"
        return Button {
            if locked { premiumInfo = true }
            else { field(\.paper).wrappedValue = item.id }
        } label: {
            VStack(spacing: 6) {
                ChatWallpaperView(design: sample)
                    .frame(width: 68, height: 84).clipShape(RoundedRectangle(cornerRadius: 12))
                    .overlay { RoundedRectangle(cornerRadius: 12).stroke(style.paper == item.id ? Theme.accent : Theme.line, lineWidth: 2) }
                    .overlay {
                        if locked { Image(systemName: "lock.fill").foregroundStyle(.white) }
                        else if style.paper == item.id { checkmark }
                    }
                Text(item.name).font(.gram(12, .medium)).lineLimit(1).minimumScaleFactor(0.85)
            }.frame(width: 72).padding(.vertical, 4)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(locked ? "\(item.name), GRAM Premium" : item.name)
        .accessibilityAddTraits(style.paper == item.id ? .isSelected : [])
    }
}
