import SwiftUI

/// The incoming list follows the current owner, even after a transfer.
// The seller stored in an old offer is not necessarily the person who can answer it.
struct GiftOffersView: View {
    let gift: GiftSummary?
    let focused: String?
    let changed: (Bool) -> Void
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var session: Session
    @State private var outgoing: Bool
    @State private var items = [GiftOffer]()
    @State private var summaries = [String: GiftSummary]()
    @State private var loading = false
    @State private var saving = false
    @State private var failure: String?
    @State private var result: String?
    @State private var review: Decision?
    @State private var active = false

    init(gift: GiftSummary? = nil, outgoing: Bool = false, focused: String? = nil, changed: @escaping (Bool) -> Void = { _ in }) {
        self.gift = gift
        self.focused = focused
        self.changed = changed
        _outgoing = State(initialValue: outgoing)
    }

    private enum Answer: String { case accept, decline, cancel }
    private struct Decision: Identifiable {
        let offer: GiftOffer
        let answer: Answer
        let giftName: String
        var id: String { offer.id + answer.rawValue }
        var title: String {
            switch answer {
            case .accept: "Продать за \(offer.amountStars) ★?"
            case .decline: "Отклонить предложение?"
            case .cancel: "Отозвать предложение?"
            }
        }
        var detail: String {
            switch answer {
            case .accept: "Подарок \(giftName) перейдёт к @\(offer.buyer?.username ?? ""). Передачу нельзя отменить."
            case .decline: "Покупателю вернутся зарезервированные звёзды. Подарок \(giftName) останется у вас."
            case .cancel: "Резерв \(offer.heldStars ?? 0) ★ за \(giftName) вернётся на ваш баланс."
            }
        }
    }

    var body: some View {
        NavigationStack {
            List {
                if gift == nil {
                    Picker("Предложения", selection: $outgoing) {
                        Text("Входящие").tag(false)
                        Text("Исходящие").tag(true)
                    }
                    .pickerStyle(.segmented).disabled(saving)
                }
                if let result { Text(result).foregroundStyle(Theme.online) }
                if let failure {
                    Text(failure).foregroundStyle(Theme.unread)
                    Button("Обновить") { Task { await load() } }.disabled(saving)
                }
                if loading || saving { ProgressView() }
                if items.isEmpty && !loading && failure == nil {
                    ContentUnavailableView("Нет предложений", systemImage: "tray")
                }
                ForEach(items) { offer in
                    entry(offer)
                        .task(id: offer.giftId) {
                            guard gift == nil, let key = offer.giftId, summaries[key] == nil else { return }
                            if let value = try? await API.shared.get("/api/gifts/" + key, as: GiftSummary.self), !Task.isCancelled {
                                summaries[key] = value
                            }
                        }
                }
            }
            .navigationTitle(gift?.name ?? "Предложения")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Закрыть") { dismiss() }.accessibilityIdentifier("offers.close")
                }
            }
            .alert(item: $review) { decision in
                Alert(title: Text(decision.title), message: Text(decision.detail),
                      primaryButton: .destructive(Text("Подтвердить")) { Task { await answer(decision) } },
                      secondaryButton: .cancel(Text("Отмена")))
            }
            .onAppear { active = true }.onDisappear { active = false }
            .task(id: outgoing) {
                result = nil
                items = []
                await load()
            }
            .refreshable { if !saving && !loading { await load() } }
        }
        .presentationDragIndicator(.visible)
    }

    private func entry(_ offer: GiftOffer) -> some View {
        let item = gift ?? summaries[offer.giftId ?? ""]
        let serial = item?.serialNumber.map { " #\($0)" } ?? ""
        let name = (item?.name ?? "Подарок") + serial
        return VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 12) {
                if let item { GiftTile(gift: item).frame(width: 58, height: 58) }
                VStack(alignment: .leading, spacing: 3) {
                    Text(name).font(.headline)
                    if let username = outgoing ? (item?.ownerUsername ?? offer.seller?.username) : offer.buyer?.username {
                        Text("@" + username).font(.subheadline).foregroundStyle(Theme.muted)
                    }
                }
                Spacer()
                Text("\(offer.amountStars) ★").font(.headline).foregroundStyle(.yellow)
            }
            HStack {
                Text(offer.statusLabel)
                if offer.pending, let until = offer.expiresAt {
                    Text("до \(DateText.day(until)) · \(DateText.time(until))")
                }
            }
            .font(.footnote).foregroundStyle(Theme.muted)
            if offer.pending {
                if outgoing {
                    Button("Отозвать предложение") {
                        review = Decision(offer: offer, answer: .cancel, giftName: name)
                    }
                    .accessibilityIdentifier("offers.cancel")
                } else if offer.buyer?.username != session.me?.username {
                    HStack(spacing: 20) {
                        if item?.isOwnedByMe == true && item?.auctionId == nil {
                            Button("Принять") { review = Decision(offer: offer, answer: .accept, giftName: name) }
                                .accessibilityIdentifier("offers.accept")
                        }
                        Button("Отклонить", role: .destructive) { review = Decision(offer: offer, answer: .decline, giftName: name) }
                            .accessibilityIdentifier("offers.decline")
                    }
                }
            }
        }
        .buttonStyle(.borderless)
        .disabled(loading || saving)
        .padding(.vertical, 6)
    }

    private func load() async {
        let direction = outgoing
        let path = gift.map { "/api/gifts/\($0.id)/offers" } ?? (direction ? "/api/gifts/offers/outgoing" : "/api/gifts/offers/incoming")
        loading = true
        failure = nil
        defer { if direction == outgoing { loading = false } }
        do {
            var rows = try await API.shared.get(path, as: [GiftOffer].self)
            guard direction == outgoing, !Task.isCancelled else { return }
            if let focused, let index = rows.firstIndex(where: { $0.id == focused }) {
                let top = rows.remove(at: index)
                rows.insert(top, at: 0)
            }
            items = rows
        } catch {
            if !Task.isCancelled, direction == outgoing { failure = error.localizedDescription }
        }
    }

    private func answer(_ decision: Decision) async {
        guard !saving, !loading, decision.offer.pending,
              items.contains(decision.offer), outgoing == (decision.answer == .cancel) else { return }
        saving = true
        defer { saving = false }
        let path = "/api/gifts/offers/" + decision.offer.id + "/" + decision.answer.rawValue
        result = nil
        do {
            if decision.answer == .accept {
                _ = try await API.shared.post(path, as: GiftSummary.self)
                result = "Подарок продан за \(decision.offer.amountStars) ★"
            } else {
                let updated = try await API.shared.post(path, as: GiftOffer.self)
                result = updated.statusLabel
            }
            let sold = decision.answer == .accept
            if let id = decision.offer.giftId { summaries[id] = nil }
            changed(sold)
            if gift != nil && sold {
                if active { dismiss() }
            } else { await load() }
            if let user = session.me, let fresh = try? await API.shared.get("/api/users/" + user.username, as: User.self),
               fresh.id == user.id, session.me?.id == fresh.id {
                session.me = fresh
            }
        } catch {
            items = []
            failure = error.localizedDescription
        }
    }
}
