import SwiftUI

struct GiftCollectionGrid: View {
    let gifts: [GiftSummary]
    let mine: Bool
    let open: (GiftSummary) -> Void
    @State private var query = ""
    @State private var scope = Scope.all
    @State private var order = Order.collection
    @State private var searching = false

    private enum Scope: String, CaseIterable {
        case all = "Все"
        case upgraded = "Улучшенные"
        case original = "Без улучшения"
        case regular = "Обычные"
        case pinned = "Закреплённые"
        case showcased = "На витрине"
        case sale = "На продаже"
        case hidden = "Скрытые"
    }
    private enum Order: String, CaseIterable {
        case collection = "Как в профиле"
        case newest = "Сначала новые"
        case oldest = "Сначала старые"
        case value = "По стоимости"
        case serial = "По номеру"
    }

    private var filtered: [GiftSummary] {
        let term = query.trimmingCharacters(in: .whitespacesAndNewlines)
        let matches = gifts.filter { item in
            guard mine || item.hiddenInProfile != true else { return false }
            if !term.isEmpty {
                let serial = item.serialNumber.map { "#\($0)" }
                let keys = [item.name, item.modelName, item.symbol, item.backdrop, item.rarity, serial, item.designSlug]
                if !keys.compactMap({ $0 }).contains(where: { $0.localizedCaseInsensitiveContains(term) }) { return false }
            }
            switch scope {
            case .all: return true
            case .upgraded: return item.isUpgraded
            case .original: return !item.isUpgraded && item.canUpgrade == true
            case .regular: return item.canUpgrade == false || item.design.hasPrefix("regular-")
            case .pinned: return item.isPinned == true
            case .showcased: return item.showcasedAs != nil
            case .sale: return item.isForSale
            case .hidden: return item.hiddenInProfile == true
            }
        }
        switch order {
        case .collection: return matches
        case .newest: return matches.sorted { ($0.receivedAt ?? "") > ($1.receivedAt ?? "") }
        case .oldest: return matches.sorted { ($0.receivedAt ?? "") < ($1.receivedAt ?? "") }
        case .value:
            func value(_ item: GiftSummary) -> Int { item.salePriceStars ?? item.valueStars ?? 0 }
            return matches.sorted { value($0) > value($1) }
        case .serial: return matches.sorted { ($0.serialNumber ?? .max) < ($1.serialNumber ?? .max) }
        }
    }

    var body: some View {
        let visible = filtered
        VStack(spacing: 12) {
            HStack(spacing: 12) {
                Menu {
                    Picker("Фильтр", selection: $scope) {
                        ForEach(Scope.allCases.filter { mine || $0 != .hidden }, id: \.self) { item in
                            Text(item.rawValue).tag(item)
                        }
                    }
                } label: {
                    HStack(spacing: 6) {
                        Text(scope.rawValue).font(.subheadline.bold()).lineLimit(1)
                        Text("\(visible.count)").foregroundStyle(Theme.muted).font(.caption.bold())
                        Image(systemName: "chevron.down").font(.caption)
                    }.frame(minHeight: 44)
                }.accessibilityIdentifier("collection.filter")
                Spacer()
                Button {
                    searching.toggle()
                    if !searching { query = "" }
                } label: {
                    Image(systemName: searching ? "xmark" : "magnifyingglass").frame(width: 44, height: 44)
                }
                .accessibilityLabel(searching ? "Закрыть поиск" : "Найти подарок")
                .accessibilityIdentifier("collection.search")
                Menu {
                    Picker("Порядок", selection: $order) {
                        ForEach(Order.allCases, id: \.self) { item in Text(item.rawValue).tag(item) }
                    }
                } label: {
                    Image(systemName: "arrow.up.arrow.down").frame(width: 44, height: 44)
                }.accessibilityLabel("Порядок подарков")
            }.foregroundStyle(.primary)
            if searching {
                TextField("Название, номер или модель", text: $query).autocorrectionDisabled()
                    .padding(12).background(Theme.tile, in: RoundedRectangle(cornerRadius: 14))
            }
            if visible.isEmpty {
                Text("Нет подходящих подарков").foregroundStyle(Theme.muted)
                Button("Сбросить фильтры") { query = ""; scope = .all; order = .collection }
            }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 9), count: 3), spacing: 16) {
                ForEach(visible) { gift in
                    Button { open(gift) } label: { tile(gift) }
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("collection.gift." + gift.id)
                }
            }
        }.padding(.horizontal, 12).padding(.bottom, 16)
    }

    private func tile(_ gift: GiftSummary) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            GiftTile(gift: gift)
                .overlay(alignment: .topLeading) {
                    if gift.hiddenInProfile == true || gift.isPinned == true || gift.showcasedAs != nil {
                        Image(systemName: gift.hiddenInProfile == true ? "eye.slash.fill" : gift.isPinned == true ? "pin.fill" : "sparkles")
                            .font(.caption).padding(6).background(.black.opacity(0.52), in: Circle()).padding(6)
                    }
                }
            Text(gift.name ?? "Подарок").font(.gram(13, .semibold)).lineLimit(1)
            if let price = gift.salePriceStars {
                Text("\(price) ★").font(.caption.bold()).foregroundStyle(.yellow)
            } else {
                Text(gift.wornModel ?? gift.serialNumber.map { "#\($0)" } ?? "Оригинал")
                    .font(.caption).lineLimit(1).foregroundStyle(Theme.muted)
            }
        }.contentShape(Rectangle())
    }
}
