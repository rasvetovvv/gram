import SwiftUI

enum GiftOperation: String, Identifiable {
    case upgrade, transfer, sell, withdraw, buy, craft, exchange, discard, allowOffers, refuseOffers, offer, auction
    var id: String { rawValue }

    var title: String {
        switch self {
        case .upgrade: "Улучшить"
        case .transfer: "Передать"
        case .sell: "Выставить на продажу"
        case .withdraw: "Снять с продажи"
        case .buy: "Купить"
        case .offer: "Предложить цену"
        case .auction: "Выставить на аукцион"
        case .craft: "Крафт"
        case .exchange: "Обменять на звёзды"
        case .discard: "Удалить подарок"
        case .allowOffers: "Принимать предложения"
        case .refuseOffers: "Отключить предложения"
        }
    }

    var icon: String {
        switch self {
        case .upgrade: "sparkles"
        case .transfer: "paperplane"
        case .sell: "tag"
        case .withdraw: "tag.slash"
        case .buy: "bag"
        case .offer: "bubble.left.and.bubble.right"
        case .auction: "timer"
        case .craft: "hammer"
        case .exchange: "star.circle"
        case .discard: "trash"
        case .allowOffers: "bubble.left"
        case .refuseOffers: "bubble.left.fill"
        }
    }

    func displayPrice(_ gift: GiftSummary) -> Int? {
        switch self {
        case .upgrade: gift.upgradePriceStars
        case .transfer: gift.transferFeeStars
        case .withdraw, .buy: gift.salePriceStars
        case .exchange: gift.exchangeStars
        default: nil
        }
    }
}

struct GiftReceipt {
    let title: String
    var gift: GiftSummary?
    var detail: String?
    var lost = false
}

struct GiftResultView: View {
    let receipt: GiftReceipt

    var body: some View {
        VStack(spacing: 14) {
            if let gift = receipt.gift { GiftTile(gift: gift).frame(width: 160) }
            else {
                Image(systemName: receipt.lost ? "flame" : "checkmark.circle.fill")
                    .font(.system(size: 54)).foregroundStyle(receipt.lost ? Color.orange : Theme.online)
            }
            Text(receipt.title).font(.title3.bold()).accessibilityIdentifier("gift.receipt")
            if let caption = receipt.detail { Text(caption).font(.subheadline).foregroundStyle(Theme.muted) }
        }.multilineTextAlignment(.center).padding(20)
    }
}

struct GiftOperationView: View {
    let gift: GiftSummary
    let action: GiftOperation
    @Binding var requesting: Bool
    let finished: (GiftReceipt) -> Void
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var session: Session
    @State private var recipient = ""
    @State private var note = ""
    @State private var price = ""
    @State private var hours = 24
    @State private var keepDetails = true
    @State private var candidates: [GiftSummary] = []
    @State private var selected: [String] = []
    @State private var confirming = false
    @State private var problem: String?
    @State private var visible = false
    @State private var needsRefresh = false

    private var handle: String {
        let value = recipient.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return value.hasPrefix("@") ? String(value.dropFirst()) : value
    }

    private var canSubmit: Bool {
        guard !requesting, !needsRefresh else { return false }
        switch action {
        case .sell, .offer, .auction: return (1...1_000_000).contains(Int(price) ?? 0)
        case .transfer:
            return handle.range(of: "^[a-z][a-z0-9_]{2,31}$", options: .regularExpression) != nil
                && handle != session.me?.username.lowercased() && note.unicodeScalars.count <= 200
        case .craft: return gift.canUseInCraft && (1...4).contains(selected.count) && selected.contains(gift.id)
        default: return true
        }
    }

    private var caption: String {
        let amount = action.displayPrice(gift) ?? 0
        switch action {
        case .upgrade: return "Спишется \(amount) ★. Модель, фон и символ выпадут случайно. Повторное улучшение невозможно."
        case .transfer: return "Подарок перейдёт к @\(handle). Комиссия \(amount) ★. В чате появится сообщение о передаче."
        case .auction: return "Начальная цена \(price) ★, срок \(hours) ч. После первой ставки отменить аукцион нельзя. Ставка в последнюю минуту продлевает торги."
        case .offer: return "На балансе зарезервируется \(price) ★ на \(hours) ч. Если владелец согласится, подарок перейдёт вам. При отказе, отмене или истечении срока звёзды вернутся."
        case .sell: return "Любой пользователь сможет сразу купить этот подарок за \(price) ★."
        case .withdraw: return "Подарок исчезнет с рынка и останется в вашей коллекции."
        case .buy: return "Со счёта спишется \(amount) ★. Если цена изменится, покупка отменится."
        case .craft:
            let serials = candidates.filter { selected.contains($0.id) }.compactMap { $0.serialNumber }.map { "#\($0)" }
            return "Шанс успеха \(GiftCraftInput.chance(for: selected.count))%. Выбранные подарки (\(selected.count)) \(serials.joined(separator: ", ")) сгорят в любом случае. При неудаче вы ничего не получите."
        case .exchange: return "Вы получите \(amount) ★. Подарок исчезнет из коллекции навсегда."
        case .discard: return "Подарок будет удалён навсегда. Звёзды за удаление не начисляются."
        case .allowOffers: return "Другие пользователи смогут предлагать свою цену за этот подарок."
        case .refuseOffers: return "Новые предложения о покупке этого подарка будут отключены."
        }
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    HStack(spacing: 14) {
                        GiftTile(gift: gift).frame(width: 68, height: 68)
                        VStack(alignment: .leading, spacing: 4) {
                            Text(gift.name ?? "Подарок").font(.headline)
                            if let serial = gift.serialNumber { Text("#\(serial)").foregroundStyle(Theme.muted) }
                        }
                    }
                }
                fields
                Section {
                    if let problem { Text(problem).font(.subheadline).foregroundStyle(Theme.unread) }
                    if requesting {
                        HStack { ProgressView(); Text("Выполняем операцию…") }
                        Text("Закрытие окна не отменит запрос.").font(.footnote)
                    } else if needsRefresh {
                        Text("Откройте коллекцию заново и проверьте результат.").font(.footnote)
                    } else {
                        if canSubmit { Text(caption).font(.subheadline).foregroundStyle(Theme.muted) }
                        Button(action == .craft ? "Начать крафт" : action.title) { confirming = true }
                            .disabled(!canSubmit).accessibilityIdentifier("gift.review")
                    }
                }
            }
            .scrollDismissesKeyboard(.interactively)
            .disabled(requesting)
            .navigationTitle(action.title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Закрыть") { dismiss() }.accessibilityIdentifier("gift.operation.close")
                }
            }
            .alert(action.title + "?", isPresented: $confirming) {
                Button("Отмена", role: .cancel) {}
                Button("Подтвердить", role: destructive ? .destructive : nil) { Task { await submit() } }
            } message: { Text(caption) }
            .task { if action == .craft { await loadCandidates() } }
            .onAppear { visible = true }
            .onDisappear { visible = false }
        }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
    }

    private var destructive: Bool { [GiftOperation.transfer, .craft, .discard, .exchange].contains(action) }

    @ViewBuilder private var fields: some View {
        switch action {
        case .sell, .offer, .auction:
            Section("Стоимость в Stars") {
                TextField("От 1 до 1 000 000", text: $price).keyboardType(.numberPad)
                    .accessibilityIdentifier("gift.price")
                if action == .offer || action == .auction {
                    Picker("Срок", selection: $hours) {
                        ForEach(action == .auction ? [1, 6, 12, 24, 48, 72] : [6, 12, 24, 36, 48, 72], id: \.self) { Text("\($0) ч").tag($0) }
                    }
                }
            }
        case .transfer:
            Section("Получатель") {
                TextField("@username", text: $recipient).textInputAutocapitalization(.never).autocorrectionDisabled()
                TextField("Сообщение", text: $note, axis: .vertical).lineLimit(1...4)
                Text("\(note.unicodeScalars.count) / 200").font(.footnote).foregroundStyle(Theme.muted)
            }
        case .upgrade:
            Section {
                Toggle("Сохранить отправителя и сообщение", isOn: $keepDetails)
            } footer: {
                if !keepDetails { Text("Эти сведения будут удалены без возможности восстановления.") }
            }
        case .craft:
            Section("Один дизайн · до 4 подарков") {
                if candidates.isEmpty {
                    if problem == nil { ProgressView() }
                    else { Button("Загрузить ещё раз") { Task { await loadCandidates() } } }
                }
                ForEach(candidates) { item in
                    let included = selected.contains(item.id)
                    Button {
                        if included { selected.removeAll { $0 == item.id } }
                        else if selected.count < 4 { selected.append(item.id) }
                    } label: {
                        HStack {
                            GiftTile(gift: item).frame(width: 44, height: 44)
                            Text("#\(item.serialNumber ?? 0) · \(item.wornModel ?? item.name ?? "Подарок")")
                            Spacer()
                            Image(systemName: included ? "checkmark.circle.fill" : "circle")
                        }
                    }
                    .buttonStyle(.plain)
                    .disabled(item.id == gift.id || (!included && selected.count >= 4))
                    .accessibilityAddTraits(included ? .isSelected : [])
                }
            }
        default: EmptyView()
        }
    }

    private func loadCandidates() async {
        guard let username = session.me?.username else { return }
        problem = nil
        do {
            let items = try await API.shared.get("/api/gifts?owner=" + username, as: [GiftSummary].self)
            guard let current = items.first(where: { $0.id == gift.id && $0.canUseInCraft }) else {
                problem = "Этот подарок уже недоступен для крафта."
                return
            }
            candidates = current.craftCandidates(in: items)
            selected = [gift.id]
        } catch { problem = error.localizedDescription }
    }

    private func submit() async {
        guard canSubmit else { return }
        requesting = true
        problem = nil
        defer { requesting = false }
        let account = session.me?.id
        do {
            let receipt = try await perform()
            guard session.me?.id == account else { return }
            finished(receipt)
            if visible { dismiss() }
            if let username = session.me?.username,
               let fresh = try? await API.shared.get("/api/users/" + username, as: User.self),
               fresh.id == account, session.me?.id == account {
                session.me = fresh
            }
        } catch let error as API.Failure where (400..<500).contains(error.status) {
            problem = error.localizedDescription
            needsRefresh = [403, 404, 409].contains(error.status)
        } catch {
            // Never repeat a request when the response may have been lost after settlement.
            needsRefresh = true
            problem = "Не удалось подтвердить результат операции."
        }
    }

    private struct StartAuction: Encodable { let startPrice: Int; let hours: Int }
    private struct Offer: Encodable { let amountStars: Int; let hours: Int }
    private struct Transfer: Encodable { let toUsername: String; let note: String? }
    private struct Upgrade: Encodable { let keepOriginalDetails: Bool }
    private struct Buy: Encodable { let expectedPriceStars: Int }
    private struct Offers: Encodable { let offersDisabled: Bool }
    private struct Exchange: Decodable { let creditedStars: Int; let balance: Int }

    private func perform() async throws -> GiftReceipt {
        let path = "/api/gifts/" + gift.id
        let api = API.shared
        let stale = API.Failure(status: 409, message: "Условия операции изменились.")
        // Reconfirm ownership and server prices before spending or consuming an item.
        let current = try await api.get(path, as: GiftSummary.self)
        guard current.id == gift.id, current.isOwnedByMe == (action != .buy && action != .offer),
              current.ownerUsername == gift.ownerUsername, current.auctionId == nil,
              current.isForSale == gift.isForSale, current.salePriceStars == gift.salePriceStars,
              current.isUpgraded == gift.isUpgraded, current.canUpgrade == gift.canUpgrade,
              action.displayPrice(current) == action.displayPrice(gift) else { throw stale }
        switch action {
        case .auction:
            guard current.isUpgraded, !current.isForSale, let value = Int(price) else { throw stale }
            let lot = try await api.post(path + "/auction", StartAuction(startPrice: value, hours: hours), as: AuctionLot.self)
            return GiftReceipt(title: "Аукцион начался", gift: lot.lot.preview, detail: "Начальная цена \(lot.nextMinBid) ★")
        case .offer:
            guard current.offersDisabled == false, let value = Int(price) else { throw stale }
            let offer = try await api.post(path + "/offers", Offer(amountStars: value, hours: hours), as: GiftOffer.self)
            return GiftReceipt(title: "Предложение отправлено", gift: current,
                               detail: "Зарезервировано \(offer.heldStars ?? offer.amountStars) ★. Отозвать можно в исходящих предложениях.")
        case .sell, .withdraw:
            let value = action == .sell ? Int(price) : nil
            guard action != .sell || value != nil else { throw stale }
            let item = try await api.put(path + "/listing", GiftListing(priceStars: value), as: GiftSummary.self)
            return GiftReceipt(title: value == nil ? "Снят с продажи" : "Выставлен на продажу",
                               gift: item, detail: item.salePriceStars.map { "\($0) ★" })
        case .upgrade:
            let item = try await api.post(path + "/upgrade", Upgrade(keepOriginalDetails: keepDetails), as: GiftSummary.self)
            return GiftReceipt(title: "Подарок улучшен", gift: item, detail: item.wornModel)
        case .transfer:
            let text = note.trimmingCharacters(in: .whitespacesAndNewlines)
            let data = Transfer(toUsername: handle, note: text.isEmpty ? nil : text)
            let item = try await api.post(path + "/transfer", data, as: GiftSummary.self)
            return GiftReceipt(title: "Подарок передан", gift: item, detail: "@" + (item.ownerUsername ?? handle))
        case .buy:
            guard let value = current.salePriceStars else { throw stale }
            let item = try await api.post(path + "/buy", Buy(expectedPriceStars: value), as: GiftSummary.self)
            return GiftReceipt(title: "Подарок куплен", gift: item, detail: "\(value) ★")
        case .exchange:
            guard current.canDiscard == true, current.exchangeStars != nil else { throw stale }
            let response = try await api.post(path + "/exchange", as: Exchange.self)
            return GiftReceipt(title: "Зачислено \(response.creditedStars) ★", detail: "Баланс \(response.balance) ★")
        case .discard:
            guard current.canDiscard == true else { throw stale }
            try await api.delete(path)
            return GiftReceipt(title: "Подарок удалён")
        case .craft:
            guard current.canUseInCraft, let target = current.designSlug else { throw stale }
            let input = GiftCraftInput(giftIds: selected, target: target)
            let output = try await api.post("/api/gifts/craft", input, as: GiftCraftResult.self)
            if output.success, let item = output.gift {
                return GiftReceipt(title: "Новый коллекционный подарок", gift: item, detail: item.wornModel)
            }
            return GiftReceipt(title: "Крафт не удался", detail: "Сгорело подарков — \(output.burned.count)", lost: true)
        case .allowOffers, .refuseOffers:
            let off = action == .refuseOffers
            let item = try await api.patch(path + "/offers", Offers(offersDisabled: off), as: GiftSummary.self)
            return GiftReceipt(title: off ? "Предложения отключены" : "Предложения включены", gift: item)
        }
    }
}
