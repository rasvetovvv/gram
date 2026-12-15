import SwiftUI

/// Keep the exit outside the scrolling artwork, including when the sheet fills the screen.
struct GiftDetailContainer<Content: View>: View {
    @Environment(\.dismiss) private var dismiss
    var busy = false
    @ViewBuilder let content: () -> Content

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 12) {
                Text("Подарок").font(.headline)
                Spacer()
                if busy { ProgressView() }
                Button { dismiss() } label: {
                    Image(systemName: "xmark").font(.system(size: 15, weight: .bold))
                        .foregroundStyle(.primary)
                        .frame(width: 34, height: 34).background(Theme.tile, in: Circle())
                        .frame(width: 44, height: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Закрыть подарок")
                .accessibilityIdentifier("gift.close")
            }
            .padding(.leading, 20).padding(.trailing, 10).padding(.top, 8)
            ScrollView {
                content().frame(maxWidth: .infinity)
            }
            .disabled(busy)
        }
        .background(Theme.canvas)
        .presentationDetents([.height(470), .large])
        .presentationDragIndicator(.visible)
    }
}

struct GiftSheet: View {
    let gift: GiftSummary
    var changed: () -> Void = {}
    @State private var full: GiftSummary?
    @State private var loadError: String?
    @State private var retry = 0

    var body: some View {
        GiftItemDetails(gift: full ?? gift, loadError: loadError, retry: { retry += 1 }, changed: changed)
            .task(id: retry) {
                // Chat messages, cover decorations and stickers contain only GiftCompact.
                guard gift.isOwnedByMe == nil || retry > 0 else { return }
                loadError = nil
                do {
                    let result = try await API.shared.get("/api/gifts/" + gift.id, as: GiftSummary.self)
                    guard !Task.isCancelled else { return }
                    if result.id == gift.id { full = result }
                    else { loadError = "Не удалось сверить подарок." }
                } catch {
                    if !Task.isCancelled { loadError = error.localizedDescription }
                }
            }
    }
}

private struct GiftItemDetails: View {
    let gift: GiftSummary
    let loadError: String?
    let retry: () -> Void
    let changed: () -> Void
    private var owner: Bool { gift.isOwnedByMe == true }
    @State private var operation: GiftOperation?
    @State private var result: GiftReceipt?
    @State private var offersOpen = false
    @State private var auctionOpen = false
    @EnvironmentObject private var session: Session
    @Environment(\.dismiss) private var dismiss
    @State private var problem: String?
    @State private var saving = false
    @State private var confirmingHide = false
    @State private var visible = false
    private let slots = ["featured", "cover2", "cover3", "cover4", "name"]
    private struct Slot: Encodable { let slot: String }
    private struct Visibility: Encodable { let hidden: Bool }

    var body: some View {
        GiftDetailContainer(busy: saving) {
            VStack(spacing: 12) {
                if let result {
                    GiftResultView(receipt: result)
                } else {
                    details
                }
            }
            .padding(.top, 10).padding(.bottom, 24)
        }
        .sheet(isPresented: $auctionOpen) {
            if let key = gift.auctionId {
                NavigationStack {
                    AuctionDetail(key: key) {
                        changed()
                        retry()
                    }
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button("Закрыть") { auctionOpen = false }
                        }
                    }
                }
            }
        }
        .sheet(isPresented: $offersOpen) {
            GiftOffersView(gift: gift) { sold in
                if sold { result = GiftReceipt(title: "Подарок продан") }
                changed()
            }
        }
        .sheet(item: $operation) { action in
            GiftOperationView(gift: gift, action: action, requesting: $saving) { receipt in
                result = receipt
                changed()
            }
        }
        .onAppear { visible = true }
        .onDisappear { visible = false }
        .confirmationDialog("Скрыть подарок?", isPresented: $confirmingHide, titleVisibility: .visible) {
            Button("Скрыть", role: .destructive) { Task { await update("hide") } }
        } message: { Text("Подарок исчезнет из публичной коллекции и с витрины. Закрепление будет снято.") }
    }

    @ViewBuilder private var details: some View {
        GiftTile(gift: gift).frame(width: 150)
        Text(gift.name ?? "Подарок").font(.gram(22, .bold))
        HStack(spacing: 10) {
            if let serial = gift.serialNumber { Text("#\(serial)") }
            if let model = gift.modelName, !model.isEmpty { Text("· \(model)") }
            if let value = gift.valueStars, value > 0 { Label("\(value)", systemImage: "star.fill").foregroundStyle(Color(hex: 0xffd24b)) }
        }
        .font(.gram(15, .semibold)).foregroundStyle(Theme.muted)
        if let note = gift.message, !note.isEmpty {
            Text("«\(note)»").font(.gram(15)).multilineTextAlignment(.center).padding(.horizontal, 24)
        }
        if let problem { Text(problem).font(.footnote).foregroundStyle(Theme.unread) }
        HStack(spacing: 8) {
            if owner {
                if gift.hiddenInProfile != true {
                    Menu {
                        ForEach(Array(slots.enumerated()), id: \.element) { index, slot in
                            let locked = index > 0 && session.me?.isPremium != true
                            let selected = gift.showcasedAs == slot
                            Button { Task { await update(slot) } } label: {
                                Label(index == 4 ? "У имени" : "На обложке · \(index + 1)",
                                      systemImage: selected ? "checkmark" : locked ? "lock" : "sparkles")
                            }.disabled(selected || locked)
                        }
                        if let slot = gift.showcasedAs, slots.contains(slot) {
                            Button("Убрать с витрины", role: .destructive) { Task { await update("clear") } }
                        }
                    } label: { label("Витрина", "sparkles") }
                        .accessibilityIdentifier("gift.slots")
                }
                Menu {
                    if gift.hiddenInProfile == true {
                        Button("Показать в профиле") { Task { await update("show") } }
                    } else {
                        Button(gift.isPinned == true ? "Открепить" : "Закрепить") { Task { await update("pin") } }
                        Button("Скрыть из профиля", role: .destructive) { confirmingHide = true }
                    }
                } label: { label("Коллекция", "ellipsis.circle") }
            }
            ShareLink(item: API.shared.url("/gift/\(gift.id)")) {
                label("Поделиться", "square.and.arrow.up")
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 16)
        if let loadError {
            Text(loadError).font(.footnote).foregroundStyle(Theme.muted)
            Button("Загрузить сведения ещё раз", action: retry)
        } else if gift.isOwnedByMe == nil {
            ProgressView("Загружаем сведения…")
        } else {
            if gift.auctionId != nil {
                Button("Открыть аукцион") { auctionOpen = true }.buttonStyle(.borderedProminent)
            }
            GiftInfo(gift: gift) { operation = $0 }
            if owner && gift.canUpgrade == true {
                Button { offersOpen = true } label: {
                    Label("Предложения покупателей", systemImage: "tray.full")
                        .frame(minHeight: 44)
                }
                .accessibilityIdentifier("gift.offers")
            }
        }
    }

    private func label(_ title: String, _ icon: String) -> some View {
        VStack(spacing: 3) {
            Image(systemName: icon).font(.gram(17))
            Text(title).font(.gram(12, .semibold))
        }
        .frame(maxWidth: .infinity).frame(height: 56)
        .glass(RoundedRectangle(cornerRadius: 16, style: .continuous), interactive: true)
    }

    private func update(_ action: String) async {
        guard owner && !saving else { return }
        saving = true
        defer { saving = false }
        let base = "/api/gifts/" + gift.id
        do {
            switch action {
            case "clear":
                guard let slot = gift.showcasedAs, slots.contains(slot) else { return }
                session.me = try await API.shared.delete("/api/users/me/showcase/" + slot, as: User.self)
            case "pin":
                if gift.isPinned == true { try await API.shared.delete(base + "/pin") }
                else { _ = try await API.shared.post(base + "/pin", as: GiftSummary.self) }
            case "hide", "show":
                _ = try await API.shared.patch(base + "/visibility", Visibility(hidden: action == "hide"), as: GiftSummary.self)
            default:
                guard slots.contains(action) else { return }
                session.me = try await API.shared.put(base + "/showcase", Slot(slot: action), as: User.self)
            }
            changed()
            if visible { dismiss() }
        } catch { problem = error.localizedDescription }
    }
}

private struct GiftInfo: View {
    let gift: GiftSummary
    let select: (GiftOperation) -> Void
    @State private var historyOpen = false

    var body: some View {
        VStack(spacing: 14) {
            if !operations.isEmpty {
                VStack(spacing: 0) {
                    ForEach(operations) { action in
                        Button { select(action) } label: {
                            HStack {
                                Image(systemName: action.icon).frame(width: 24)
                                Text(action.title).font(.subheadline.weight(.semibold))
                                Spacer()
                                if let price = action.displayPrice(gift) {
                                    Text("\(price) ★").font(.subheadline.weight(.medium)).foregroundStyle(.yellow)
                                }
                                Image(systemName: "chevron.right").font(.caption).foregroundStyle(Theme.muted)
                            }
                            .padding(.horizontal, 14).frame(minHeight: 48).contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("gift.action." + action.rawValue)
                        if action != operations.last { Divider().padding(.leading, 46) }
                    }
                }
                .background(Theme.tile, in: RoundedRectangle(cornerRadius: 18))
            }
            VStack(spacing: 10) {
                if let owner = gift.ownerUsername { row("Владелец", "@" + owner) }
                if let by = gift.senderLabel { row("Отправитель", by) }
                if let date = gift.receivedAt { row("Получен", DateText.day(date)) }
                if let title = gift.communityTitle { row("Сообщество", title) }
                if let model = gift.wornModel { row("Модель", model) }
                if let backdrop = gift.backdrop, !backdrop.isEmpty { row("Фон", backdrop) }
                if let symbol = gift.symbol, !symbol.isEmpty { row("Символ", symbol) }
                if let count = gift.editionSize, count > 0 { row("Тираж", count.formatted()) }
                if let price = gift.salePriceStars { row("На продаже", "\(price) ★") }
                if gift.auctionId != nil { row("Статус", "На аукционе") }
                if let until = gift.exchangeUntil, gift.canDiscard == true {
                    row("Обмен до", DateText.day(until) + " · " + DateText.time(until))
                }
                if let events = gift.provenance, !events.isEmpty {
                    Divider()
                    DisclosureGroup("История владения", isExpanded: $historyOpen) {
                        ForEach(Array(events.enumerated().reversed()), id: \.offset) { _, item in
                            HStack(spacing: 10) {
                                Image(systemName: item.event == "minted" ? "sparkles" : "arrow.right.circle")
                                    .foregroundStyle(Theme.accent)
                                VStack(alignment: .leading, spacing: 3) {
                                    if item.event == "minted" { Text("Подарок создан") }
                                    else if let from = item.fromUser, let to = item.toUser {
                                        Text("@\(from.username) → @\(to.username)")
                                    } else { Text("Передача подарка") }
                                    Text(DateText.day(item.occurredAt)).font(.caption).foregroundStyle(Theme.muted)
                                }
                                Spacer()
                            }.padding(.top, 10)
                        }
                    }.accessibilityIdentifier("gift.history")
                }
            }
            .font(.subheadline).padding(16).background(Theme.tile, in: RoundedRectangle(cornerRadius: 18))
        }.padding(.horizontal, 16)
    }

    private func row(_ title: String, _ value: String) -> some View {
        HStack(alignment: .firstTextBaseline) {
            Text(title).foregroundStyle(Theme.muted)
            Spacer(minLength: 12)
            Text(value).multilineTextAlignment(.trailing).textSelection(.enabled)
        }
    }

    private var operations: [GiftOperation] {
        guard gift.isOwnedByMe == true else {
            guard gift.isOwnedByMe == false && gift.canTrade else { return [] }
            var options = [GiftOperation]()
            if gift.salePriceStars != nil { options.append(.buy) }
            if gift.offersDisabled == false { options.append(.offer) }
            return options
        }
        if gift.canDiscard == true {
            if gift.exchangeStars != nil, let until = DateText.date(gift.exchangeUntil), until > Date() {
                return [.exchange, .discard]
            }
            return [.discard]
        }
        guard gift.canTrade else { return [] }
        var list = [GiftOperation]()
        if !gift.isForSale {
            if !gift.isUpgraded && gift.upgradePriceStars != nil { list.append(.upgrade) }
            if gift.isUpgraded && gift.transferFeeStars != nil { list.append(.transfer) }
            if gift.isUpgraded { list.append(.auction) }
        }
        list.append(gift.isForSale ? .withdraw : .sell)
        if gift.canUseInCraft { list.append(.craft) }
        if let disabled = gift.offersDisabled { list.append(disabled ? .allowOffers : .refuseOffers) }
        return list
    }
}
