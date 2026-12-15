import SwiftUI

struct GiftMarketView: View {
    private enum Sort: String, CaseIterable {
        case recent, low = "price-asc", high = "price-desc"
        var title: String {
            switch self {
            case .recent: "Недавно выставлены"
            case .low: "Сначала дешевле"
            case .high: "Сначала дороже"
            }
        }
    }

    @State private var sort = Sort.recent
    @State private var auctions = false
    @State private var listings = [MarketGift]()
    @State private var lots = [AuctionLot]()
    @State private var search = ""
    @State private var loading = false
    @State private var issue: String?
    @State private var opened: GiftSummary?
    @State private var generation = 0

    var body: some View {
        ScrollView {
            VStack(spacing: 16) {
                Picker("Раздел", selection: $auctions) {
                    Text("В продаже").tag(false)
                    Text("Аукционы").tag(true)
                }.pickerStyle(.segmented)
                if loading { ProgressView().padding() }
                else if let issue {
                    Text(issue).font(.footnote).foregroundStyle(Theme.unread)
                    Button("Загрузить ещё раз") { Task { await load() } }
                } else if auctions { auctionList }
                else { fixedPrices }
                TabBarClearance()
            }.padding(.horizontal, 14)
        }
        .background(Theme.canvas)
        .navigationTitle("Маркет подарков").navigationBarTitleDisplayMode(.inline)
        .searchable(text: $search, prompt: "Название, номер, владелец")
        .sheet(item: $opened) { summary in
            GiftSheet(gift: summary) { Task { await load() } }
        }
        .task(id: auctions ? "auction" : sort.rawValue) { await load() }
        .refreshable { await load() }
    }

    private func matches(_ item: MarketGift) -> Bool {
        let term = search.trimmingCharacters(in: .whitespacesAndNewlines)
        let values = [item.name, "#\(item.serialNumber)", "@" + item.owner.username, item.model ?? ""]
        return term.isEmpty || values.contains { $0.localizedCaseInsensitiveContains(term) }
    }

    @ViewBuilder private var fixedPrices: some View {
        let available = listings.filter(matches)
        HStack {
            Menu {
                Picker("Порядок", selection: $sort) {
                    ForEach(Sort.allCases, id: \.self) { Text($0.title).tag($0) }
                }
            } label: { Label(sort.title, systemImage: "arrow.up.arrow.down").font(.subheadline) }
            Spacer()
            Text("\(available.count)").foregroundStyle(Theme.muted)
        }
        if available.isEmpty { empty }
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 146), spacing: 12)], spacing: 20) {
            ForEach(available) { item in
                Button { opened = item.preview } label: { cell(item) }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("market.gift." + item.id)
            }
        }
    }

    @ViewBuilder private var auctionList: some View {
        let available = lots.filter { matches($0.lot) }
        if available.isEmpty { empty }
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 146), spacing: 12)], spacing: 20) {
            ForEach(available) { auction in
                NavigationLink {
                    AuctionDetail(key: auction.id) { Task { await load() } }
                } label: {
                    VStack(alignment: .leading, spacing: 6) {
                        cell(auction.lot)
                        HStack(spacing: 5) {
                            Image(systemName: "timer")
                            if let end = DateText.date(auction.endsAt), end > Date() {
                                Text(end, style: .relative)
                            } else { Text("Завершён") }
                        }.font(.caption).foregroundStyle(Theme.muted)
                    }
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("market.auction." + auction.id)
            }
        }
    }

    private var empty: some View {
        ContentUnavailableView(search.isEmpty ? "Пока нет лотов" : "Ничего не найдено", systemImage: "storefront")
    }

    private func cell(_ item: MarketGift) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            GiftTile(gift: item.preview)
            Text(item.name).font(.headline).lineLimit(1)
            Text("@" + item.owner.username).font(.footnote).foregroundStyle(Theme.muted).lineLimit(1)
            HStack {
                Text("\(item.priceStars) ★").font(.subheadline.bold()).foregroundStyle(.yellow)
                Spacer()
                if item.isMine == true { Text("Ваш").font(.caption.bold()).foregroundStyle(Theme.muted) }
            }
        }.contentShape(Rectangle())
    }

    private func load() async {
        generation += 1
        let now = generation
        loading = true
        issue = nil
        defer { if generation == now { loading = false } }
        do {
            if auctions {
                let fresh = try await API.shared.get("/api/gifts/auctions", as: [AuctionLot].self)
                guard !Task.isCancelled, now == generation else { return }
                lots = fresh
            } else {
                let fresh = try await API.shared.get("/api/gifts/market?sort=" + sort.rawValue + "&limit=120", as: [MarketGift].self)
                guard !Task.isCancelled, now == generation else { return }
                listings = fresh
            }
        } catch { if now == generation && !Task.isCancelled { issue = error.localizedDescription } }
    }
}

struct AuctionDetail: View {
    let key: String
    var changed: () -> Void = {}
    @EnvironmentObject private var session: Session
    @State private var auction: AuctionLot?
    @State private var amount = ""
    @State private var errorText: String?
    @State private var action: Review?
    @State private var submitting = false
    @State private var version = 0
    @State private var reloadNeeded = false
    private var path: String { "/api/gifts/auctions/" + key }
    private struct Input: Encodable { let amount: Int }

    private enum Review: Identifiable {
        case bid(Int), withdraw
        var id: String {
            switch self {
            case .bid(let value): "Сделать ставку \(value) ★?"
            case .withdraw: "Снять лот с аукциона?"
            }
        }
        var detail: String {
            switch self {
            case .bid: "Звёзды спишутся сразу и вернутся, если ставку перебьют. Отменить ставку нельзя."
            case .withdraw: "Подарок останется в вашей коллекции. Снять лот можно только до первой ставки."
            }
        }
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                if let auction {
                    GiftTile(gift: auction.lot.preview).frame(width: 174)
                    Text("\(auction.lot.name) #\(auction.lot.serialNumber)").font(.title2.bold())
                    Text("@" + auction.seller.username).foregroundStyle(Theme.muted)
                    if auction.active {
                        if let end = DateText.date(auction.endsAt) {
                            Text(end, format: .dateTime.day().month().hour().minute())
                        }
                    } else { Text(outcome(auction)).font(.headline) }
                    Text("\(auction.lot.priceStars) ★").font(.title.bold()).foregroundStyle(.yellow)
                    if let errorText { Text(errorText).font(.footnote).foregroundStyle(Theme.unread) }
                    if submitting { ProgressView() }
                    else if reloadNeeded { Button("Обновить лот") { Task { await refresh() } } }
                    else if auction.active { controls(auction) }
                    if !auction.bids.isEmpty { history(auction) }
                } else if let errorText {
                    Text(errorText).foregroundStyle(Theme.unread)
                    Button("Повторить") { Task { await refresh() } }
                } else { ProgressView() }
                TabBarClearance()
            }.padding(16).frame(maxWidth: .infinity)
        }
        .navigationTitle("Аукцион").navigationBarTitleDisplayMode(.inline)
        .scrollDismissesKeyboard(.interactively)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                ShareLink(item: API.shared.url("/gift/auction/" + key))
            }
        }
        .alert(item: $action) { review in
            Alert(title: Text(review.id), message: Text(review.detail),
                  primaryButton: .default(Text("Подтвердить")) { Task { await submit(review) } },
                  secondaryButton: .cancel(Text("Отмена")))
        }
        .task(id: key) {
            await refresh()
            while !Task.isCancelled, auction?.active == true {
                do { try await Task.sleep(nanoseconds: 20_000_000_000) } catch { break }
                if !submitting && action == nil { await refresh() }
            }
        }
        .refreshable { if !submitting { await refresh() } }
    }

    @ViewBuilder private func controls(_ auction: AuctionLot) -> some View {
        if auction.cancellable {
            Button("Снять лот", role: .destructive) { action = .withdraw }.buttonStyle(.bordered)
        } else if auction.isMine { Text("Есть ставки. Дождитесь окончания торгов.").font(.subheadline) }
        else if auction.leading { Label("Ваша ставка лидирует", systemImage: "checkmark.circle.fill").foregroundStyle(Theme.online) }
        else {
            Text("Минимальная ставка \(auction.nextMinBid) ★").font(.subheadline).foregroundStyle(Theme.muted)
            TextField("Сумма в звёздах", text: $amount)
                .keyboardType(.numberPad).textFieldStyle(.roundedBorder)
            Button("Сделать ставку") {
                if let value = Int(amount) { action = .bid(value) }
            }
            .buttonStyle(.borderedProminent)
            .disabled(!auction.mayBid(Int(amount) ?? 0))
            .accessibilityIdentifier("auction.bid")
        }
    }

    private func history(_ auction: AuctionLot) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Ставки · \(auction.bidsCount)").font(.headline)
            ForEach(auction.bids) { bid in
                HStack {
                    VStack(alignment: .leading) {
                        Text("@" + bid.bidder.username)
                        Text(DateText.short(bid.createdAt)).font(.caption).foregroundStyle(Theme.muted)
                    }
                    Spacer()
                    Text("\(bid.amount) ★").font(.subheadline.bold())
                }
            }
        }.padding(16).background(Theme.tile, in: RoundedRectangle(cornerRadius: 18))
    }

    private func outcome(_ item: AuctionLot) -> String {
        if let winner = item.winner { return "Победитель @" + winner.username }
        return item.status == "cancelled" ? "Снят с аукциона" : "Завершён без ставок"
    }

    private func refresh() async {
        version += 1
        let stamp = version
        do {
            let item = try await API.shared.get(path, as: AuctionLot.self)
            guard stamp == version, !Task.isCancelled else { return }
            if auction?.active == true && !item.active { changed() }
            auction = item
            reloadNeeded = false
            errorText = nil
        } catch {
            if stamp == version, !Task.isCancelled {
                errorText = error.localizedDescription
                reloadNeeded = true
            }
        }
    }

    private func submit(_ review: Review) async {
        guard !submitting, !reloadNeeded, let item = auction else { return }
        version += 1
        submitting = true
        defer { submitting = false }
        do {
            switch review {
            case .bid(let value):
                guard item.mayBid(value) else { errorText = "Проверьте новую минимальную ставку."; return }
                auction = try await API.shared.post(path + "/bids", Input(amount: value), as: AuctionLot.self)
            case .withdraw:
                guard item.cancellable else { return }
                auction = try await API.shared.post(path + "/cancel", as: AuctionLot.self)
            }
            amount = ""
            errorText = nil
            changed()
            if let me = session.me, let fresh = try? await API.shared.get("/api/users/" + me.username, as: User.self),
               session.me?.id == fresh.id { session.me = fresh }
        } catch {
            errorText = error.localizedDescription
            reloadNeeded = true
        }
    }
}
