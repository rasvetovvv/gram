import SwiftUI

private struct MedalEdge: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        for i in 0...200 {
            let a = Double(i) * .pi / 100
            let radius = (0.445 + 0.048 * cos(10 * a)) * Double(min(rect.width, rect.height))
            let p = CGPoint(x: rect.midX + CGFloat(radius * cos(a)), y: rect.midY + CGFloat(radius * sin(a)))
            if i == 0 { path.move(to: p) } else { path.addLine(to: p) }
        }
        path.closeSubpath()
        return path
    }
}

private extension Badge {
    var tone: (String, Color, Color) {
        switch rarity {
        case "legendary": ("Легендарный", Color(hex: 0xfb7185), Color(hex: 0xe11d48))
        case "epic": ("Эпический", Color(hex: 0x60a5fa), Color(hex: 0x1d4ed8))
        case "rare": ("Редкий", Color(hex: 0x818cf8), Color(hex: 0x3730a3))
        default: ("Обычный", Color(hex: 0x8b8f98), Color(hex: 0x3f3f46))
        }
    }

    var rim: [Color] {
        switch slug {
        case "official": [Color(hex: 0x8fd0ff), Color(hex: 0x2f6ce0)]
        case "founder": [Color(hex: 0xf7d774), Color(hex: 0xc2882b)]
        case "og", "early": [Color(hex: 0xf3c64b), Color(hex: 0xa855f7)]
        case "pass-winter": [Color(hex: 0xa6dff7), Color(hex: 0x5d68cb)]
        case "pass-aurora": [Color(hex: 0x79ddd4), Color(hex: 0x7762d7)]
        default: [.white, tone.1, tone.2]
        }
    }

    static let initials = ["official":"G", "og":"OG", "founder":"1", "legend":"L", "early":"E"]
    static let symbols = [
        "sponsor":"heart.fill", "maker":"hammer.fill", "collector":"square.stack.3d.up.fill",
        "sniper":"scope", "night_player":"moon.stars.fill", "premium":"star.fill",
        "verified":"checkmark.shield.fill", "curator":"bookmark.fill", "upgrader":"arrow.up.circle.fill",
        "gifter":"gift.fill", "handler":"at", "author":"pencil", "writer":"book.fill",
        "storyteller":"camera.fill", "commenter":"text.bubble.fill", "popular":"person.2.fill",
        "voice":"mic.fill", "channel":"megaphone.fill", "starman":"star.circle.fill",
        "veteran":"medal.fill", "streak":"flame.fill", "chatter":"bubble.left.and.bubble.right.fill",
        "pass-winter":"snowflake", "pass-mittens":"flame.fill", "pass-snowdrift":"mappin",
        "pass-first-light":"sun.max.fill", "pass-fir":"gift.fill", "pass-midnight":"moon.fill",
        "pass-north-star":"location.north.circle.fill", "pass-long-night":"crown.fill",
        "pass-aurora":"sparkles", "pass-frostflake":"star.fill", "pass-solstice":"bell.fill"
    ]
}

struct BadgeIcon: View {
    let badge: Badge
    var size: CGFloat = 38

    var body: some View {
        let tone = badge.tone
        ZStack {
            MedalEdge().fill(LinearGradient(colors: badge.rim, startPoint: .top, endPoint: .bottom))
            MedalEdge().fill(LinearGradient(colors: [tone.1, tone.2], startPoint: .top, endPoint: .bottom))
                .overlay(MedalEdge().stroke(.white.opacity(0.18), lineWidth: 0.6))
                .scaleEffect(0.87)
            if let url = API.shared.media(badge.imageUrl) {
                AsyncImage(url: url) { phase in
                    if let image = phase.image { image.resizable().scaledToFit() }
                    else { emblem }
                }.frame(width: size * 0.6, height: size * 0.6)
            } else { emblem }
        }
        .frame(width: size, height: size)
        .foregroundStyle(.white)
        .accessibilityElement(children: .ignore).accessibilityLabel(badge.title)
    }

    @ViewBuilder private var emblem: some View {
        if let text = Badge.initials[badge.slug] {
            Text(text).font(.gram(size * (text.count > 1 ? 0.32 : 0.48), .black))
        } else {
            Image(systemName: Badge.symbols[badge.slug] ?? "trophy.fill")
                .resizable().scaledToFit().frame(width: size * 0.45, height: size * 0.45)
        }
    }
}

struct BadgeSheet: View {
    let badge: Badge
    var body: some View {
        ScrollView {
            VStack(spacing: 12) {
                BadgeIcon(badge: badge, size: 96).shadow(color: badge.tone.1.opacity(0.32), radius: 25)
                Text(badge.title).font(.gram(22, .bold))
                HStack {
                    Text(badge.tone.0).foregroundStyle(badge.tone.1)
                    if let points = badge.points { Text("· \(points) очк.").foregroundStyle(Theme.muted) }
                }.font(.gram(14, .semibold))
                if let text = badge.description, !text.isEmpty { Text(text).font(.body) }
                if let requirement = badge.qualification, !requirement.isEmpty {
                    Text(requirement).font(.subheadline).foregroundStyle(Theme.muted)
                }
                if let issuer = badge.issuer {
                    Text([issuer, DateText.day(badge.issuedAt)].filter { !$0.isEmpty }.joined(separator: " · "))
                        .font(.footnote.weight(.medium)).foregroundStyle(Theme.muted)
                }
            }.multilineTextAlignment(.center).frame(maxWidth: .infinity).padding(24)
        }.background(Theme.canvas).presentationDragIndicator(.visible)
    }
}

struct BadgePicker: View {
    let changed: (User) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var shelf: BadgeShelf?
    @State private var selection: [String] = []
    @State private var failure: String?
    @State private var saving = false
    @State private var detail: Badge?
    private struct Choice: Encodable { let slugs: [String] }

    var body: some View {
        NavigationStack {
            Group {
                if let shelf {
                    List {
                        Section {
                            ForEach(selection, id: \.self) { key in
                                if let badge = shelf.badges.first(where: { $0.id == key })?.badge {
                                    HStack {
                                        BadgeIcon(badge: badge, size: 34)
                                        Text(badge.title).lineLimit(1)
                                        Spacer()
                                        Button { toggle(key, shelf) } label: { Image(systemName: "minus.circle.fill") }
                                            .buttonStyle(.borderless).accessibilityLabel("Снять \(badge.title)")
                                    }
                                }
                            }.onMove { from, to in selection.move(fromOffsets: from, toOffset: to) }
                        } header: {
                            Text("В профиле · \(selection.count) из \(shelf.limit)")
                        } footer: {
                            Text(selection.isEmpty ? "Без ручного выбора GRAM показывает значки, выданные командой." :
                                 "Перетащите строки, чтобы изменить порядок. Нажмите на значок ниже, чтобы узнать подробности.")
                        }
                        .environment(\.editMode, .constant(.active))
                        section("Получены", shelf: shelf, earned: true)
                        section("Как получить", shelf: shelf, earned: false)
                    }.scrollContentBackground(.hidden).background(Theme.canvas)
                } else if let failure {
                    ContentUnavailableView {
                        Label("Значки не загрузились", systemImage: "rosette")
                    } description: { Text(failure) } actions: { Button("Повторить") { Task { await load() } } }
                } else { ProgressView() }
            }
            .navigationTitle("Значки").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Закрыть") { dismiss() }.disabled(saving) }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Готово") { Task { await save() } }
                        .disabled(saving || shelf == nil || selection == shelf?.slots)
                        .accessibilityIdentifier("badges.save")
                }
            }
            .disabled(saving).interactiveDismissDisabled(saving)
            .sheet(item: $detail) { BadgeSheet(badge: $0).presentationDetents([.medium, .large]) }
            .safeAreaInset(edge: .bottom) {
                if let failure, shelf != nil { Text(failure).foregroundStyle(Theme.unread).padding().background(.bar) }
            }
            .task { if shelf == nil { await load() } }
        }
    }

    @ViewBuilder private func section(_ title: String, shelf: BadgeShelf, earned: Bool) -> some View {
        let rows = shelf.badges.filter { $0.earned == earned }
        if !rows.isEmpty {
            Section("\(title) · \(rows.count)") {
                ForEach(rows) { offer in
                    HStack(spacing: 12) {
                        Button { detail = offer.badge } label: {
                            HStack(spacing: 12) {
                                BadgeIcon(badge: offer.badge, size: 44)
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(offer.badge.title).font(.gram(15, .semibold))
                                    Text(earned ? offer.badge.tone.0 : offer.badge.qualification ?? "Награда команды GRAM")
                                        .foregroundStyle(Theme.muted).font(.footnote).fixedSize(horizontal: false, vertical: true)
                                    if !earned, let target = offer.target, target > 0, let count = offer.progress {
                                        HStack {
                                            ProgressView(value: Double(min(count, target)), total: Double(target)).tint(offer.badge.tone.1)
                                            Text("\(count)/\(target)").font(.caption.monospacedDigit())
                                        }
                                    }
                                }.multilineTextAlignment(.leading)
                                Spacer(minLength: 0)
                            }.contentShape(Rectangle())
                        }.buttonStyle(.plain).accessibilityIdentifier("badges.inspect." + offer.id)
                        if earned {
                            let on = selection.contains(offer.id)
                            Button { toggle(offer.id, shelf) } label: {
                                Image(systemName: on ? "checkmark.circle.fill" : "plus.circle").font(.title2)
                                    .frame(width: 40, height: 44)
                            }.buttonStyle(.borderless).disabled(!on && selection.count >= shelf.limit)
                                .accessibilityLabel((on ? "Снять " : "Выбрать ") + offer.badge.title)
                                .accessibilityIdentifier("badges.toggle." + offer.id)
                        } else { Image(systemName: "lock").foregroundStyle(Theme.muted) }
                    }
                }
            }
        }
    }

    private func toggle(_ key: String, _ shelf: BadgeShelf) {
        withAnimation(.snappy) { selection = shelf.toggling(key, in: selection) }
    }
    private func load() async {
        failure = nil
        do {
            let data: BadgeShelf = try await API.shared.get("/api/users/me/badges")
            selection = data.slots
            shelf = data
        } catch { failure = error.localizedDescription }
    }
    private func save() async {
        guard !saving else { return }
        saving = true
        defer { saving = false }
        do {
            let updated: User = try await API.shared.put("/api/users/me/badges", Choice(slugs: selection))
            changed(updated)
            dismiss()
        } catch { failure = error.localizedDescription }
    }
}
