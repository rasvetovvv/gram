import SwiftUI
import PhotosUI
import AVKit
import UIKit
import UniformTypeIdentifiers

// MARK: Models

struct StoryFeedEntry: Codable, Identifiable, Hashable {
    var author: User
    var stories: [ProfileStory]
    var hasUnseen: Bool?
    var isMe: Bool?
    var id: String { author.id }
}

struct StoryCreate: Encodable {
    var title: String
    var mediaUrl: String
}

struct StarWallet: Codable { var balance: Int }

struct StarTransaction: Codable, Identifiable, Hashable {
    let id: String
    var amount: Int
    var balanceAfter: Int?
    var kind: String?
    var description: String?
    var counterparty: User?
    var createdAt: String?
}

struct GiftModelItem: Codable, Identifiable, Hashable {
    let id: String
    var slug: String
    var name: String
    var description: String?
    var imageUrl: String?
    var accent: String?
    var rarity: String?
    var priceStars: Int
    var editionSize: Int?
    var minted: Int?
    var remaining: Int?
    var limited: Bool?
    var soldOut: Bool?
    var categoryLabel: String?

    var summary: GiftSummary {
        GiftSummary(id: id, name: name, slug: slug, rarity: rarity, imageUrl: imageUrl, accent: accent)
    }
}

struct GiftCategory: Codable, Hashable { var key: String; var label: String; var count: Int? }

struct GiftPurchaseResult: Codable { var spentStars: Int? }

struct PremiumBenefit: Codable, Hashable { var slug: String; var title: String; var description: String?; var soon: Bool? }
struct PremiumLimit: Codable, Hashable { var slug: String; var title: String; var free: Int; var premium: Int }
struct PremiumEntitlement: Codable, Hashable { var active: Bool?; var expiresAt: String?; var cancelledAt: String?; var giftedBy: User? }
struct PremiumPlan: Codable {
    var periodDays: Int?
    var priceStars: Int
    var benefits: [PremiumBenefit]?
    var limits: [PremiumLimit]?
    var entitlement: PremiumEntitlement?
    var starsBalance: Int?
}

struct PremiumPurchase: Encodable { var plan = "monthly" }

// MARK: Stories

/// The stories row over the feed, as in Android and Telegram: your own circle first (tap to add),
/// then people with something new, ringed in GRAM's gradient.
struct StoriesBar: View {
    @EnvironmentObject private var session: Session
    @State private var entries: [StoryFeedEntry] = []
    @State private var opened: StoryFeedEntry?
    @State private var adding = false

    var body: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 14) {
                Button { adding = true } label: {
                    VStack(spacing: 4) {
                        ZStack(alignment: .bottomTrailing) {
                            AvatarView(url: session.me?.avatarUrl, name: session.me?.name ?? "G", size: 62)
                            Image(systemName: "plus").font(.gram(12, .black)).foregroundStyle(.white)
                                .frame(width: 22, height: 22).background(Theme.accent, in: Circle())
                                .overlay(Circle().stroke(Theme.canvas, lineWidth: 2))
                        }
                        .padding(4)
                        Text("Моя история").font(.gram(11)).lineLimit(1).minimumScaleFactor(0.85)
                    }
                    .frame(width: 74)
                }
                .buttonStyle(.plain)
                ForEach(entries.filter { $0.isMe != true }) { entry in
                    Button { opened = entry } label: {
                        VStack(spacing: 4) {
                            AvatarView(url: entry.author.avatarUrl, name: entry.author.name, size: 62)
                                .padding(4)
                                .overlay(Circle().stroke(entry.hasUnseen == false ? AnyShapeStyle(Theme.tile) : AnyShapeStyle(AngularGradient(colors: [Color(hex: 0xa984ff), Theme.accent, Color(hex: 0x33ccb8), Color(hex: 0xa984ff)], center: .center)), lineWidth: 2.5))
                            Text(entry.author.name).font(.gram(11)).lineLimit(1)
                        }
                        .frame(width: 74)
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 12).padding(.vertical, 6)
        }
        .scrollIndicators(.hidden)
        .fullScreenCover(item: $opened) { entry in
            StoryPlayer(entries: entries.filter { $0.isMe != true }, start: entry) { Task { await load() } }
        }
        .sheet(isPresented: $adding) {
            StoryComposerView { Task { await load() } }.environmentObject(session)
        }
        .task { await load() }
    }

    private func load() async {
        entries = (try? await API.shared.get("/api/stories/feed", as: [StoryFeedEntry].self)) ?? entries
    }
}

/// Stories one after another, five seconds each, with the progress bars on top: tap the right
/// half for the next, the left for the previous, swipe down to close.
struct StoryPlayer: View {
    let entries: [StoryFeedEntry]
    let start: StoryFeedEntry
    var closed: () -> Void = {}
    @Environment(\.dismiss) private var dismiss
    @State private var author = 0
    @State private var index = 0
    @State private var progress: Double = 0
    @State private var player: AVPlayer?
    private let tick = Timer.publish(every: 0.05, on: .main, in: .common).autoconnect()

    private var stories: [ProfileStory] { entries.indices.contains(author) ? entries[author].stories : [] }
    private var story: ProfileStory? { stories.indices.contains(index) ? stories[index] : nil }

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if let story {
                Group {
                    if story.isVideo, let player {
                        VideoPlayer(player: player)
                    } else {
                        AsyncImage(url: API.shared.media(story.mediaUrl)) { phase in
                            if let image = phase.image { image.resizable().scaledToFit() } else { ProgressView().tint(.white) }
                        }
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                HStack(spacing: 0) {
                    Color.clear.contentShape(Rectangle()).onTapGesture { step(-1) }
                    Color.clear.contentShape(Rectangle()).onTapGesture { step(1) }
                }
                VStack(spacing: 10) {
                    HStack(spacing: 4) {
                        ForEach(stories.indices, id: \.self) { item in
                            GeometryReader { proxy in
                                Capsule().fill(.white.opacity(0.3))
                                    .overlay(alignment: .leading) {
                                        Capsule().fill(.white).frame(width: proxy.size.width * (item < index ? 1 : item == index ? progress : 0))
                                    }
                            }
                            .frame(height: 3)
                        }
                    }
                    HStack(spacing: 10) {
                        let person = entries[author].author
                        AvatarView(url: person.avatarUrl, name: person.name, size: 34)
                        VStack(alignment: .leading, spacing: 0) {
                            NameLine(user: person, size: 15)
                            Text(DateText.short(story.createdAt)).font(.gram(12)).foregroundStyle(.white.opacity(0.7))
                        }
                        Spacer()
                        GlassIconButton(systemName: "xmark", label: "Закрыть") { finish() }
                    }
                    Spacer()
                    if let title = story.title, !title.isEmpty {
                        Text(title).font(.gram(17, .semibold)).multilineTextAlignment(.center)
                            .padding(12).frame(maxWidth: .infinity)
                            .background(LinearGradient(colors: [.clear, .black.opacity(0.7)], startPoint: .top, endPoint: .bottom))
                    }
                }
                .padding(12)
            }
        }
        .gesture(DragGesture(minimumDistance: 30).onEnded { value in if value.translation.height > 80 { finish() } })
        .onAppear {
            author = entries.firstIndex(where: { $0.id == start.id }) ?? 0
            prepare()
        }
        .onReceive(tick) { _ in
            guard story != nil else { return }
            progress += 0.05 / 5
            if progress >= 1 { step(1) }
        }
        .onDisappear { player?.pause() }
        .preferredColorScheme(.dark)
        .statusBarHidden()
    }

    private func prepare() {
        progress = 0
        player?.pause()
        player = nil
        guard let story else { return }
        if story.isVideo, let url = API.shared.media(story.mediaUrl) {
            player = AVPlayer(url: url)
            player?.play()
        }
        Task { _ = try? await API.shared.post("/api/stories/\(story.id)/view", as: Ignored.self) }
    }

    private func step(_ direction: Int) {
        if direction > 0 {
            if index + 1 < stories.count { index += 1 }
            else if author + 1 < entries.count { author += 1; index = 0 }
            else { finish(); return }
        } else {
            if index > 0 { index -= 1 }
            else if author > 0 { author -= 1; index = max(stories.count - 1, 0) }
        }
        prepare()
    }

    private func finish() {
        player?.pause()
        closed()
        dismiss()
    }
}

/// A new story: a picture or a clip from the library and a caption.
struct StoryComposerView: View {
    var posted: () -> Void = {}
    @Environment(\.dismiss) private var dismiss
    @State private var item: PhotosPickerItem?
    @State private var preview: UIImage?
    @State private var data: Data?
    @State private var isVideo = false
    @State private var title = ""
    @State private var sending = false
    @State private var problem: String?

    var body: some View {
        NavigationStack {
            VStack(spacing: 16) {
                PhotosPicker(selection: $item, matching: .any(of: [.images, .videos])) {
                    ZStack {
                        RoundedRectangle(cornerRadius: 22, style: .continuous).fill(Theme.surface)
                        if let preview {
                            Image(uiImage: preview).resizable().scaledToFill()
                        } else if isVideo {
                            Label("Видео выбрано", systemImage: "video.fill").font(.gram(16, .semibold))
                        } else {
                            Label("Выбрать фото или видео", systemImage: "photo.on.rectangle.angled").font(.gram(16, .semibold))
                        }
                    }
                    .frame(height: 360)
                    .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
                }
                .buttonStyle(.plain)
                TextField("Подпись", text: $title)
                    .padding(14).background(Theme.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                if let problem { Text(problem).foregroundStyle(Theme.unread).font(.footnote) }
                Spacer()
            }
            .padding(16)
            .background(Theme.canvas)
            .navigationTitle("Новая история")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { Button("Отмена") { dismiss() } }
                ToolbarItem(placement: .topBarTrailing) {
                    Button { Task { await publish() } } label: {
                        if sending { ProgressView() } else { Text("Опубликовать").bold() }
                    }
                    .disabled(data == nil || sending)
                }
            }
            .onChange(of: item) { _, picked in
                guard let picked else { return }
                Task {
                    isVideo = picked.supportedContentTypes.contains { $0.conforms(to: .movie) }
                    data = try? await picked.loadTransferable(type: Data.self)
                    preview = isVideo ? nil : data.flatMap(UIImage.init(data:))
                }
            }
        }
        .preferredColorScheme(.dark)
    }

    private func publish() async {
        guard let data else { return }
        sending = true
        defer { sending = false }
        do {
            let upload = isVideo ? data : (preview?.jpegData(compressionQuality: 0.88) ?? data)
            let stored = try await API.shared.upload("/api/users/me/stories/media", file: upload, name: isVideo ? "story.mp4" : "story.jpg", mime: isVideo ? "video/mp4" : "image/jpeg", as: Uploaded.self)
            _ = try await API.shared.post("/api/users/me/stories", StoryCreate(title: title, mediaUrl: stored.url), as: Ignored.self)
            posted()
            dismiss()
        } catch { problem = error.localizedDescription }
    }
}

// MARK: Stars

/// «Звёзды»: the balance and every movement of it, as the website's wallet.
struct StarsView: View {
    @State private var balance: Int?
    @State private var items: [StarTransaction] = []
    @State private var problem: String?

    var body: some View {
        List {
            VStack(spacing: 6) {
                Image(systemName: "star.fill").font(.gram(44))
                    .foregroundStyle(LinearGradient(colors: Looks.goldStops, startPoint: .top, endPoint: .bottom))
                Text(balance.map { "\($0)" } ?? "—").font(.gram(40, .heavy))
                Text("Баланс звёзд").foregroundStyle(Theme.muted)
            }
            .frame(maxWidth: .infinity).padding(.vertical, 16)
            .listRowBackground(Color.clear)
            if let problem { Text(problem).foregroundStyle(Theme.unread).listRowBackground(Color.clear) }
            Section("История") {
                if items.isEmpty { Text("Операций пока нет.").foregroundStyle(Theme.muted) }
                ForEach(items) { item in
                    HStack(spacing: 12) {
                        Image(systemName: item.amount >= 0 ? "arrow.down.left" : "arrow.up.right")
                            .frame(width: 34, height: 34)
                            .background((item.amount >= 0 ? Theme.online : Theme.unread).opacity(0.16), in: Circle())
                            .foregroundStyle(item.amount >= 0 ? Theme.online : Theme.unread)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(item.description ?? item.kind ?? "").font(.gram(15)).lineLimit(2)
                            Text([item.counterparty.map { "@\($0.username)" }, DateText.short(item.createdAt)].compactMap { $0 }.joined(separator: " · "))
                                .font(.gram(12)).foregroundStyle(Theme.muted)
                        }
                        Spacer()
                        Text("\(item.amount > 0 ? "+" : "")\(item.amount) ★").font(.gram(15, .bold))
                            .foregroundStyle(item.amount >= 0 ? Theme.online : .white)
                    }
                    .listRowBackground(Theme.surface)
                }
            }
        }
        .scrollContentBackground(.hidden)
        .background(Theme.canvas)
        .navigationTitle("Звёзды")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await load() }
        .task { await load() }
    }

    private func load() async {
        do {
            balance = try await API.shared.get("/api/stars/wallet", as: StarWallet.self).balance
            items = try await API.shared.get("/api/stars/transactions?limit=100", as: [StarTransaction].self)
            problem = nil
        } catch { if !(error is CancellationError) { problem = error.localizedDescription } }
    }
}

// MARK: Gift shop

/// «Подарки» shop: the catalogue by category, a design's sheet, and «Подарить» to someone or yourself.
struct GiftShopView: View {
    var recipient: String?
    var community: CommunityInfo?
    @EnvironmentObject private var session: Session
    @State private var categories: [GiftCategory] = []
    @State private var category: String?
    @State private var models: [GiftModelItem] = []
    @State private var opened: GiftModelItem?
    @State private var balance: Int?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                if let balance {
                    Label("\(balance) ★ на балансе", systemImage: "star.fill").font(.gram(14, .semibold))
                        .foregroundStyle(Color(hex: 0xffd24b))
                }
                ScrollView(.horizontal) {
                    HStack(spacing: 6) {
                        chip("Все", selected: category == nil) { category = nil }
                        ForEach(categories, id: \.key) { item in
                            chip(item.label, selected: category == item.key) { category = item.key }
                        }
                    }
                }
                .scrollIndicators(.hidden)
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 3), spacing: 8) {
                    ForEach(models) { model in
                        Button { opened = model } label: {
                            VStack(spacing: 6) {
                                GiftArt(gift: model.summary, size: 64, bare: true).frame(height: 76)
                                Text(model.name).font(.gram(12, .semibold)).lineLimit(1)
                                Text(model.soldOut == true ? "Распродан" : "\(model.priceStars) ★")
                                    .font(.gram(12, .bold))
                                    .padding(.horizontal, 10).frame(height: 24)
                                    .background(model.soldOut == true ? AnyShapeStyle(Theme.tile) : AnyShapeStyle(Theme.accent), in: Capsule())
                            }
                            .frame(maxWidth: .infinity).padding(.vertical, 10)
                            .background(Theme.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                            .overlay(alignment: .topTrailing) {
                                if model.limited == true, let left = model.remaining {
                                    Text("\(left)").font(.gram(10, .bold)).padding(.horizontal, 6).frame(height: 18)
                                        .background(Theme.unread, in: Capsule()).padding(6)
                                }
                            }
                        }
                        .buttonStyle(.plain)
                        .disabled(model.soldOut == true)
                        .accessibilityIdentifier("shop.gift." + model.id)
                    }
                }
                TabBarClearance()
            }
            .padding(16)
        }
        .background(Theme.canvas)
        .navigationTitle(community.map { "Подарок для «\($0.title)»" } ?? recipient.map { "Подарок для @\($0)" } ?? "Магазин подарков")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if recipient == nil && community == nil {
                ToolbarItem(placement: .topBarTrailing) {
                    NavigationLink { GiftMarketView() } label: { Label("Маркет", systemImage: "storefront") }
                        .accessibilityIdentifier("shop.market")
                }
            }
        }
        .sheet(item: $opened) { model in
            GiftBuySheet(model: model, recipient: recipient ?? "", community: community) { Task { await loadBalance() } }
                .environmentObject(session)
                .presentationDetents([.large]).preferredColorScheme(.dark)
        }
        .task { categories = (try? await API.shared.get("/api/gifts/categories", as: [GiftCategory].self)) ?? [] }
        .task { await loadBalance() }
        .task(id: category) {
            let query = category.map { "&category=\($0.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? $0)" } ?? ""
            models = (try? await API.shared.get("/api/gifts/catalog?scope=available\(query)", as: [GiftModelItem].self)) ?? models
        }
    }

    private func loadBalance() async {
        balance = (try? await API.shared.get("/api/stars/wallet", as: StarWallet.self))?.balance
    }

    private func chip(_ title: String, selected: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).font(.gram(14, .semibold)).padding(.horizontal, 14).frame(height: 32)
                .foregroundStyle(selected ? Color.black : Color.white)
                .background(selected ? AnyShapeStyle(Color.white) : AnyShapeStyle(Theme.surface), in: Capsule())
        }
        .buttonStyle(.plain)
    }
}

/// The reference's gift sheet: the design, who it is for, «Добавить сообщение», «Скрыть моё имя»,
/// and the price on the button. Stars are spent only after the confirmation.
struct GiftBuySheet: View {
    let model: GiftModelItem
    @State var recipient: String
    var community: CommunityInfo?
    var bought: () -> Void = {}
    @Environment(\.dismiss) private var dismiss
    @State private var message = ""
    @State private var hideName = false
    @State private var confirming = false
    @State private var sending = false
    @State private var problem: String?
    @State private var done = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    VStack(spacing: 8) {
                        GiftArt(gift: model.summary, size: 120, bare: true).frame(height: 130)
                        Text(model.name).font(.gram(22, .bold))
                        if let text = model.description, !text.isEmpty {
                            Text(text).font(.gram(14)).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
                        }
                        if model.limited == true, let size = model.editionSize {
                            Text("Тираж \(size) · осталось \(model.remaining ?? 0)").font(.gram(13)).foregroundStyle(Theme.muted)
                        }
                    }
                    .frame(maxWidth: .infinity)
                    .listRowBackground(Color.clear)
                }
                Section {
                    if let community {
                        Label(community.title, systemImage: "person.3.fill")
                        Text("Подарок получит владелец сообщества @\(community.slug). Он появится на вкладке «Подарки» сообщества.")
                            .font(.footnote).foregroundStyle(Theme.muted)
                    } else {
                        TextField("Ник получателя (пусто — себе)", text: $recipient).textInputAutocapitalization(.never).autocorrectionDisabled()
                    }
                    TextField("Сообщение", text: $message, axis: .vertical).lineLimit(1...4)
                    Toggle("Скрыть моё имя", isOn: $hideName)
                } footer: {
                    Text("С «Скрыть моё имя» получатель не увидит, кто подарил.")
                }
                if let problem { Section { Text(problem).foregroundStyle(Theme.unread) } }
                if done {
                    Section { Label("Подарок отправлен", systemImage: "checkmark.circle.fill").foregroundStyle(Theme.online) }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Theme.canvas)
            .navigationTitle("Подарок")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .topBarLeading) { Button("Закрыть") { dismiss() }.accessibilityIdentifier("gift.buy.close") } }
            .safeAreaInset(edge: .bottom) {
                Button { confirming = true } label: {
                    Group {
                        if sending { ProgressView().tint(.white) } else { Text("Подарить за \(model.priceStars) ★") }
                    }
                    .font(.gram(17, .bold)).frame(maxWidth: .infinity).frame(height: 54)
                    .background(Theme.accent, in: Capsule())
                }
                .buttonStyle(.plain)
                .disabled(sending || done)
                .padding(16)
            }
            .confirmationDialog("Подарить «\(model.name)» \(recipientLabel) за \(model.priceStars) ★?", isPresented: $confirming, titleVisibility: .visible) {
                Button("Подарить за \(model.priceStars) ★") { Task { await buy() } }
            }
        }
    }

    private var recipientLabel: String {
        if let community { return "сообществу @\(community.slug)" }
        let name = recipient.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: "@", with: "")
        return name.isEmpty ? "себе" : "@\(name)"
    }

    private func buy() async {
        guard !sending, !done else { return }
        sending = true
        defer { sending = false }
        let name = recipient.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: "@", with: "").lowercased()
        let text = message.trimmingCharacters(in: .whitespacesAndNewlines)
        do {
            _ = try await API.shared.post("/api/gifts/purchase", GiftPurchaseInput(slug: model.slug, toUsername: community == nil && !name.isEmpty ? name : nil, toCommunity: community?.slug, message: text.isEmpty ? nil : text, hideMyName: hideName, quantity: 1), as: GiftPurchaseResult.self)
            done = true
            problem = nil
            bought()
        } catch { problem = error.localizedDescription }
    }
}

// MARK: Premium

/// «GRAM Premium»: what it gives, the limits it lifts, and the monthly plan paid in Stars.
struct PremiumView: View {
    @EnvironmentObject private var session: Session
    @State private var plan: PremiumPlan?
    @State private var problem: String?
    @State private var confirming = false
    @State private var buying = false

    var body: some View {
        ScrollView {
            VStack(spacing: 16) {
                Image(systemName: "star.fill").font(.gram(64))
                    .foregroundStyle(LinearGradient(colors: [Color(hex: 0xa984ff), Color(hex: 0x4aa8ff), Color(hex: 0xff58a6)], startPoint: .topLeading, endPoint: .bottomTrailing))
                    .padding(.top, 10)
                Text("GRAM Premium").font(.gram(28, .heavy))
                if let entitlement = plan?.entitlement, entitlement.active == true {
                    Text("Активен до \(DateText.day(entitlement.expiresAt))\(entitlement.giftedBy.map { " · подарок от @\($0.username)" } ?? "")")
                        .font(.gram(15, .semibold)).foregroundStyle(Theme.online)
                } else {
                    Text("Больше возможностей и оформления").foregroundStyle(Theme.muted)
                }
                if let problem { Text(problem).foregroundStyle(Theme.unread).font(.footnote) }
                VStack(spacing: 0) {
                    ForEach(plan?.benefits ?? [], id: \.slug) { benefit in
                        HStack(alignment: .top, spacing: 12) {
                            Image(systemName: "sparkles").foregroundStyle(Color(hex: 0xa984ff)).frame(width: 26)
                            VStack(alignment: .leading, spacing: 2) {
                                HStack {
                                    Text(benefit.title).font(.gram(15, .semibold))
                                    if benefit.soon == true { Text("скоро").font(.gram(11, .bold)).padding(.horizontal, 6).background(Theme.tile, in: Capsule()) }
                                }
                                if let text = benefit.description { Text(text).font(.gram(13)).foregroundStyle(Theme.muted) }
                            }
                            Spacer(minLength: 0)
                        }
                        .padding(14)
                    }
                }
                .background(Theme.surface, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
                if let limits = plan?.limits, !limits.isEmpty {
                    VStack(spacing: 0) {
                        HStack {
                            Text("Лимит").frame(maxWidth: .infinity, alignment: .leading)
                            Text("Обычный").frame(width: 76)
                            Text("Premium").frame(width: 76)
                        }
                        .font(.gram(12, .semibold)).foregroundStyle(Theme.muted).padding(12)
                        ForEach(limits, id: \.slug) { limit in
                            HStack {
                                Text(limit.title).frame(maxWidth: .infinity, alignment: .leading)
                                Text("\(limit.free)").frame(width: 76)
                                Text("\(limit.premium)").bold().foregroundStyle(Color(hex: 0xa984ff)).frame(width: 76)
                            }
                            .font(.gram(14)).padding(.horizontal, 12).padding(.vertical, 8)
                        }
                    }
                    .background(Theme.surface, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
                }
                TabBarClearance()
            }
            .padding(16)
        }
        .background(Theme.canvas)
        .navigationTitle("Premium")
        .navigationBarTitleDisplayMode(.inline)
        .safeAreaInset(edge: .bottom) {
            if let plan, plan.entitlement?.active != true {
                Button { confirming = true } label: {
                    Group {
                        if buying { ProgressView().tint(.white) } else { Text("Подключить за \(plan.priceStars) ★ в месяц") }
                    }
                    .font(.gram(17, .bold)).frame(maxWidth: .infinity).frame(height: 54)
                    .background(LinearGradient(colors: [Color(hex: 0xa984ff), Color(hex: 0x4aa8ff)], startPoint: .leading, endPoint: .trailing), in: Capsule())
                }
                .buttonStyle(.plain)
                .disabled(buying)
                .padding(16)
            }
        }
        .confirmationDialog("Подключить Premium за \(plan?.priceStars ?? 0) ★? На балансе \(plan?.starsBalance ?? 0) ★.", isPresented: $confirming, titleVisibility: .visible) {
            Button("Подключить") { Task { await buy() } }
        }
        .task { await load() }
    }

    private func load() async {
        do { plan = try await API.shared.get("/api/premium/plan", as: PremiumPlan.self); problem = nil }
        catch { if !(error is CancellationError) { problem = error.localizedDescription } }
    }

    private func buy() async {
        buying = true
        defer { buying = false }
        do {
            _ = try await API.shared.post("/api/premium/purchase", PremiumPurchase(), as: Ignored.self)
            await load()
            if let me = try? await API.shared.get("/api/users/me", as: User.self) { session.me = me }
        } catch { problem = error.localizedDescription }
    }
}
