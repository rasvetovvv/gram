import SwiftUI

enum ProfilePanel: String, Identifiable {
    case note, visitors, badges, stickers, balance, progress, verification, marks
    var id: String { rawValue }
}

struct PublicNoteEditor: View {
    @State var text: String
    let changed: (String?) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var problem: String?
    @State private var busy = false
    private struct Note: Codable { var content: String? }
    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("О чём вы думаете?", text: $text, axis: .vertical)
                        .lineLimit(3...7).accessibilityIdentifier("note.input")
                } footer: {
                    Text("Видна всем посетителям профиля · \(text.unicodeScalars.count)/200")
                        .foregroundStyle(text.unicodeScalars.count > 200 ? Theme.unread : Theme.muted)
                }
                if let problem { Text(problem).foregroundStyle(Theme.unread) }
            }
            .navigationTitle("Заметка").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Отмена") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "Убрать" : "Сохранить") {
                        Task { await save() }
                    }.disabled(text.unicodeScalars.count > 200)
                }
            }.disabled(busy).interactiveDismissDisabled(busy)
        }.presentationDetents([.medium, .large])
    }
    private func save() async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            let value: Note = try await API.shared.put("/api/users/me/note", Note(content: text))
            changed(value.content)
            dismiss()
        } catch { problem = error.localizedDescription }
    }
}

struct ProfileVisitors: View {
    @Environment(\.dismiss) private var dismiss
    @State private var visitors: [ProfileVisitor]?
    @State private var failure: String?
    @State private var target: User?
    var body: some View {
        NavigationStack {
            List {
                if let failure {
                    Text(failure).foregroundStyle(Theme.unread)
                    Button("Повторить") { Task { await load() } }
                }
                if let visitors {
                    Section("За последние 30 дней") {
                        if visitors.isEmpty { Text("Посещений пока нет").foregroundStyle(Theme.muted) }
                        ForEach(Array(visitors.enumerated()), id: \.offset) { _, visit in
                            Button { target = visit.user } label: {
                                HStack {
                                    if let user = visit.user {
                                        AvatarView(url: user.avatarUrl, name: user.name, size: 44)
                                    } else {
                                        Image(systemName: "person.fill.questionmark").frame(width: 44, height: 44)
                                            .background(Theme.tile, in: Circle())
                                    }
                                    VStack(alignment: .leading, spacing: 4) {
                                        if let user = visit.user { NameLine(user: user) }
                                        else { Text("Анонимный посетитель") }
                                        Text(DateText.short(visit.viewedAt)).foregroundStyle(Theme.muted).font(.footnote)
                                    }
                                    Spacer()
                                    Label("\(visit.visits)", systemImage: "eye").font(.footnote).foregroundStyle(Theme.muted)
                                }
                            }.buttonStyle(.plain).disabled(visit.user == nil)
                        }
                    }
                } else if failure == nil { ProgressView() }
            }
            .navigationTitle("Посетители").navigationBarTitleDisplayMode(.inline)
            .navigationDestination(item: $target) { ProfileView(username: $0.username) }
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Закрыть") { dismiss() } } }
            .task { if visitors == nil { await load() } }.refreshable { await load() }
        }
    }

    private func load() async {
        failure = nil
        do { visitors = try await API.shared.get("/api/users/me/profile-views", as: [ProfileVisitor].self) }
        catch { if !Task.isCancelled { failure = error.localizedDescription } }
    }
}

struct ProfileFacts: View {
    let user: User
    let panel: ProfilePanel
    var body: some View {
        ScrollView {
            VStack(spacing: 16) {
                if panel == .progress {
                    LevelShield(level: user.ratingLevel ?? 0, color: user.levelColor).scaleEffect(2).padding(.vertical, 16)
                    Text("Уровень \(user.ratingLevel ?? 0)").font(.title2.bold())
                    if let p = user.ratingProgress {
                        ProgressView(value: max(0, min(p, 1))).tint(Theme.accent)
                    }
                    if let points = user.ratingPoints { LabeledContent("Очки рейтинга", value: "\(points)") }
                    if let next = user.ratingNextLevelAt { LabeledContent("Порог следующего уровня", value: "\(next)") }
                    Divider()
                    Label("Серия посещений", systemImage: "flame.fill").foregroundStyle(.orange).font(.headline)
                    LabeledContent("Сейчас", value: "\(user.streakDays ?? 0) дн.")
                    if let best = user.streakBest { LabeledContent("Рекорд", value: "\(best) дн.") }
                    if let total = user.streakTotal { LabeledContent("Всего дней", value: "\(total)") }
                    if user.streakToday == true { Label("Сегодняшний визит засчитан", systemImage: "checkmark.circle") }
                    if user.wearsCrown { Label("Корона до " + DateText.day(user.crownUntil), systemImage: "crown.fill").foregroundStyle(.yellow) }
                } else if panel == .marks {
                    Text("Значки у имени").font(.title2.bold())
                    if user.isAdmin == true { row("Команда GRAM") { AdminMark(size: 28) } }
                    if user.verified { row("Подтверждённый профиль") { VerifiedMark(size: 28) } }
                    ForEach(user.nameMarks ?? [], id: \.self) { mark in
                        row(NameMarkCatalog.all.first { $0.slug == mark }?.label ?? mark) { NameMarks(marks: [mark], size: 28) }
                    }
                    if user.isPremium == true { row("GRAM Premium") { PremiumMark(size: 28, color: user.profileColor) } }
                } else if user.verified {
                    VerifiedMark(size: 68)
                    Text(user.name).font(.title2.bold())
                    Text("Команда GRAM подтвердила, что это официальный профиль.").multilineTextAlignment(.center)
                    Text("@" + user.username).foregroundStyle(Theme.muted)
                }
            }.frame(maxWidth: .infinity).padding(24)
        }.background(Theme.canvas).presentationDetents([.medium, .large]).presentationDragIndicator(.visible)
    }
    private func row<Icon: View>(_ name: String, @ViewBuilder icon: () -> Icon) -> some View {
        HStack(spacing: 14) { icon(); Text(name); Spacer() }
    }
}

struct ProfileTileIcon: View {
    let symbol: String
    let style: String
    let accent: Color

    private var color: Color {
        switch symbol {
        case "at": Color(hex: 0x6478ff)
        case "building.2.fill": Color(hex: 0x985bea)
        case "mappin.and.ellipse": Color(hex: 0x21bd70)
        case "calendar", "gift": Color(hex: 0xf34479)
        case "text.alignleft": Color(hex: 0x838698)
        case "phone.fill": Color(hex: 0xf1a037)
        default: Color(hex: 0x16a8ea)
        }
    }
    var body: some View {
        let base = style == "color" ? color : accent
        let paint = style == "mono" || style == "plain" ? Color.white : base
        let solid = style == "color" || style == "accent"
        Image(systemName: symbol).font(.system(size: 16, weight: .semibold))
            .foregroundStyle(solid ? Color.white : paint)
            .frame(width: 36, height: 36)
            .background {
                let box = RoundedRectangle(cornerRadius: 11, style: .continuous)
                if solid { box.fill(base.gradient) }
                else if style == "outline" { box.stroke(paint.opacity(0.7), lineWidth: 1) }
                else if style != "plain" { box.fill(paint.opacity(0.13)) }
            }
    }
}

struct MembershipRow: View {
    let badge: MembershipBadge
    var body: some View {
        Link(destination: API.shared.url("/organizations/" + badge.id)) {
            HStack(spacing: 12) {
                ZStack {
                    LinearGradient(colors: [Color(css: badge.colorFrom) ?? .indigo, Color(css: badge.colorTo) ?? .purple],
                                   startPoint: .topLeading, endPoint: .bottomTrailing)
                    if badge.glyphType == "SVG", let svg = badge.glyphSvg,
                       let image = UIImage(data: Data(svg.utf8)) {
                        Image(uiImage: image).resizable().scaledToFit().padding(6)
                    } else {
                        Text(badge.glyph ?? String(badge.name.prefix(1))).font(.headline.bold())
                            .foregroundStyle(badge.glyphColor == "BLACK" ? Color.black : Color.white)
                    }
                }.frame(width: 38, height: 38).clipShape(RoundedRectangle(cornerRadius: 11))
                VStack(alignment: .leading, spacing: 3) {
                    Text(badge.name).font(.headline)
                    Text("Организация").font(.caption).foregroundStyle(Theme.muted)
                }
                Spacer()
                Image(systemName: "arrow.up.right").foregroundStyle(Theme.muted)
            }.padding(12).background(Theme.surface, in: RoundedRectangle(cornerRadius: 16))
        }.buttonStyle(.plain)
    }
}
