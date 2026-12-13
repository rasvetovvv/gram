import SwiftUI

struct StickerLayer: View {
    let stickers: [ProfileSticker]
    var fraction: CGFloat = 0.14
    var pick: (GiftSummary) -> Void

    var body: some View {
        GeometryReader { area in
            ForEach(stickers) { item in
                let pos = item.placement
                let side = area.size.width * fraction * CGFloat(pos.scale)
                Button { pick(item.gift) } label: {
                    GiftArt(gift: item.gift, size: side, bare: true)
                        .shadow(color: .black.opacity(0.38), radius: 5, y: 4)
                        .contentShape(Circle())
                }.buttonStyle(.plain)
                    .rotationEffect(.degrees(Double(pos.rotation)))
                    .position(x: area.size.width * CGFloat(pos.x), y: area.size.height * CGFloat(pos.y))
            }
        }.clipped()
    }
}

struct StickerEditor<Preview: View>: View {
    let owner: User
    let preview: Preview
    let changed: (User) -> Void
    let balance: Bool
    @Environment(\.dismiss) private var dismiss
    @State private var draft: [ProfileSticker]
    @State private var active: String?
    @State private var gifts: [GiftSummary]?
    @State private var problem: String?
    @State private var saving = false
    @State private var moving: ProfileSticker?

    private var limit: Int { owner.isPremium == true ? 8 : 3 }
    private var initial: [ProfileSticker] { (balance ? owner.balanceStickers : owner.stickers) ?? [] }

    init(owner: User, balance: Bool = false, changed: @escaping (User) -> Void, @ViewBuilder preview: () -> Preview) {
        self.owner = owner
        self.balance = balance
        self.preview = preview()
        self.changed = changed
        let saved = (balance ? owner.balanceStickers : owner.stickers) ?? []
        _draft = State(initialValue: saved)
        _active = State(initialValue: saved.last?.id)
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    preview.disabled(true).allowsHitTesting(false)
                        .accessibilityHidden(true)
                        .overlay { canvas }
                        .clipShape(RoundedRectangle(cornerRadius: 22))
                    if let id = active, let selected = draft.first(where: { $0.id == id }) {
                        controls(selected)
                    }
                    if let problem {
                        Text(problem).foregroundStyle(Theme.unread)
                        if gifts == nil { Button("Повторить") { Task { await load() } } }
                    }
                    tray
                    Text("Перетащите подарок на карточке. Выбор внизу позволяет редактировать даже перекрытые наклейки.")
                        .font(.footnote).foregroundStyle(Theme.muted)
                }.padding(.horizontal, 12).padding(.bottom, 24)
            }.background(Theme.canvas).disabled(saving)
                .navigationTitle(balance ? "Наклейки баланса" : "Наклейки профиля")
                .navigationBarTitleDisplayMode(.inline).interactiveDismissDisabled(saving)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Отмена") { dismiss() }.disabled(saving) }
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Готово") { Task { await save() } }
                            .disabled(saving || draft == initial || draft.count > limit)
                            .accessibilityIdentifier("stickers.save")
                    }
                }
                .task { if gifts == nil { await load() } }
        }
    }

    private var canvas: some View {
        GeometryReader { proxy in
            let area = proxy.size
            ForEach(draft) { item in
                let side = area.width * (balance ? 0.22 : 0.14) * CGFloat(item.scale)
                GiftArt(gift: item.gift, size: side, bare: true)
                    .rotationEffect(.degrees(Double(item.rotation)))
                    .frame(minWidth: 42, minHeight: 42)
                    .overlay { if active == item.id { Circle().strokeBorder(.white, style: StrokeStyle(lineWidth: 1.5, dash: [4, 3])) } }
                    .contentShape(Circle())
                    .onTapGesture { active = item.id }
                    .highPriorityGesture(DragGesture(minimumDistance: 2, coordinateSpace: .named("stickerBoard"))
                        .onChanged { drag in
                            guard area.width > 0, area.height > 0, let index = draft.firstIndex(where: { $0.id == item.id }) else { return }
                            if moving?.id != item.id { moving = item; active = item.id }
                            guard let origin = moving else { return }
                            draft[index].x = min(1, max(0, origin.x + Double(drag.translation.width / area.width)))
                            draft[index].y = min(1, max(0, origin.y + Double(drag.translation.height / area.height)))
                        }.onEnded { _ in moving = nil })
                    .position(x: CGFloat(item.x) * area.width, y: CGFloat(item.y) * area.height)
                    .accessibilityIdentifier("sticker." + item.id)
            }
        }.coordinateSpace(name: "stickerBoard")
    }

    private func controls(_ item: ProfileSticker) -> some View {
        VStack(spacing: 6) {
            HStack {
                Text(item.gift.name ?? "Подарок").font(.headline)
                Spacer()
                Button(role: .destructive) {
                    draft.removeAll { $0.id == item.id }
                    active = draft.last?.id
                } label: { Label("Убрать", systemImage: "trash") }.accessibilityIdentifier("stickers.remove")
            }
            HStack {
                Image(systemName: "arrow.up.left.and.arrow.down.right")
                Slider(value: Binding(get: { item.scale }, set: { value in
                    if let i = draft.firstIndex(where: { $0.id == item.id }) { draft[i].scale = value }
                }), in: 0.4...2.5, step: 0.05).accessibilityLabel("Масштаб")
                Text("\(Int((item.scale * 100).rounded()))%").frame(width: 50)
            }
            HStack {
                Image(systemName: "rotate.right")
                Slider(value: Binding(get: { Double(item.rotation) }, set: { value in
                    if let i = draft.firstIndex(where: { $0.id == item.id }) { draft[i].rotation = Int(value.rounded()) }
                }), in: -180...180, step: 1).accessibilityLabel("Поворот")
                Text("\(item.rotation)°").frame(width: 50)
            }
        }.font(.subheadline.monospacedDigit()).padding(14).background(Theme.surface, in: RoundedRectangle(cornerRadius: 18))
    }

    private var tray: some View {
        VStack(alignment: .leading) {
            Text("Ваши подарки · \(draft.count) из \(limit)").font(.headline)
            if let gifts {
                let unused = gifts.filter { gift in gift.hiddenInProfile != true && !draft.contains { $0.id == gift.id } }
                let list = draft.map(\.gift) + unused
                if list.isEmpty { Text("Нет доступных подарков").foregroundStyle(Theme.muted) }
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 60))]) {
                    ForEach(list) { gift in
                        let used = draft.contains { $0.id == gift.id }
                        Button {
                            if !used {
                                guard draft.count < limit else { return }
                                let n = draft.count
                                draft.append(ProfileSticker(gift: gift, x: n % 2 == 0 ? 0.16 : 0.84,
                                                            y: 0.15 + Double(n / 2) * 0.21, scale: 1, rotation: 0))
                            }
                            active = gift.id
                        } label: {
                            GiftArt(gift: gift, size: 56).clipShape(RoundedRectangle(cornerRadius: 14))
                                .overlay(RoundedRectangle(cornerRadius: 14).stroke(active == gift.id ? Color.white : .clear, lineWidth: 2))
                                .overlay(alignment: .topTrailing) {
                                    if used { Image(systemName: "checkmark.circle.fill").symbolRenderingMode(.palette).foregroundStyle(.white, Theme.accent) }
                                }
                        }.buttonStyle(.plain).disabled(!used && draft.count >= limit)
                            .opacity(!used && draft.count >= limit ? 0.45 : 1)
                            .accessibilityIdentifier("stickers.choose." + gift.id)
                    }
                }
            } else if problem == nil { ProgressView() }
        }
    }

    private func load() async {
        problem = nil
        do { gifts = try await API.shared.get("/api/gifts?owner=" + owner.username, as: [GiftSummary].self) }
        catch { problem = error.localizedDescription }
    }

    private struct Input: Encodable { let stickers: [ProfileSticker.Placement] }
    private func save() async {
        guard !saving else { return }
        saving = true
        defer { saving = false }
        do {
            let path = "/api/users/me/stickers/" + (balance ? "balance" : "profile")
            let updated: User = try await API.shared.put(path, Input(stickers: draft.map(\.placement)))
            changed(updated)
            dismiss()
        } catch { problem = error.localizedDescription }
    }
}
