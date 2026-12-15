import SwiftUI

extension GramText {
    func attributed(tint: Color = Theme.accent) -> AttributedString {
        var result = AttributedString()
        for part in parts {
            var run = AttributedString(part.text)
            var intent: InlinePresentationIntent = []
            if part.styles.contains(.bold) { intent.insert(.stronglyEmphasized) }
            if part.styles.contains(.italic) { intent.insert(.emphasized) }
            if part.styles.contains(.code) { intent.insert(.code); run.font = .system(.callout, design: .monospaced) }
            if !intent.isEmpty { run.inlinePresentationIntent = intent }
            if part.styles.contains(.underline) { run.underlineStyle = .single }
            if part.styles.contains(.strike) { run.strikethroughStyle = .single }
            if let url = part.url {
                run.link = url
                run.foregroundColor = tint
                run.underlineStyle = .single
            }
            result += run
        }
        return result
    }
}

private struct CardDetails {
    var title: String
    var detail: String
    var picture: String?
    var gift: GiftSummary?
    var round = false
    var verified = false
    var community = false
}

private struct Auction: Decodable {
    struct Lot: Decodable {
        let giftId: String
        let name: String
        let serialNumber: Int
        let imageUrl: String?
        let designSlug: String?
        let model: String?
        let accent: String?
    }
    let lot: Lot
    let nextMinBid: Int
    let bidsCount: Int
    let status: String
}
private struct ReleaseInfo: Decodable {
    let design: GiftModelItem
    let title: String
    let giftsLeft: Int
    let totalGifts: Int
}
private struct OrganizationInfo: Decodable {
    struct Badge: Decodable { let name: String }
    let organization: Badge
    let membersCount: Int
}

extension GramLink {
    fileprivate var heading: (name: String, icon: String) {
        switch kind {
        case .post: ("Публикация", "text.bubble.fill")
        case .profile: ("Профиль", "person.fill")
        case .community: ("Сообщество", "person.3.fill")
        case .channel: ("Канал", "megaphone.fill")
        case .invite: ("Приглашение", "person.badge.plus")
        case .tag: ("Хештег", "number")
        case .gift: ("Подарок", "gift.fill")
        case .auction: ("Аукцион", "hammer.fill")
        case .release: ("Выпуск подарков", "sparkles")
        case .organization: ("Организация", "building.2.fill")
        case .chat: ("Чат", "bubble.left.and.bubble.right.fill")
        case .archive: ("Архив", "archivebox.fill")
        case .page: ("GRAM", "link")
        case .external: ("Ссылка", "globe")
        }
    }

    fileprivate var fallback: CardDetails {
        let title: String
        switch kind {
        case .tag: title = "#" + key
        case .profile, .channel, .community: title = "@" + key
        case .page: title = Self.pageNames[key] ?? "GRAM"
        case .external: title = key
        default: title = heading.name
        }
        return CardDetails(title: title, detail: kind == .external ? url.path : "imlarp.xyz")
    }

    /// Reading a card must never register a profile visit, join a group,
    /// mark a chat read, or request a URL from a third party.
    fileprivate func details() async throws -> CardDetails {
        let api = API.shared
        switch kind {
        case .post:
            let post: Post = try await api.get("/api/feed/" + key)
            let title = post.communityTitle ?? post.author?.name ?? "Публикация"
            if post.sensitive == true { return CardDetails(title: title, detail: "Материал 18+") }
            let caption = post.content.flatMap { $0.isEmpty ? nil : $0 }
            return CardDetails(title: title, detail: caption ?? post.fileName ?? (post.videoUrl != nil ? "Видео" : "Фото"),
                               picture: post.picture, verified: post.communityVerified ?? post.author?.verified ?? false)
        case .community:
            let value: CommunityInfo = try await api.get("/api/communities/" + key)
            return CardDetails(title: value.title, detail: "\(value.membersCount) участн. · \(value.postsCount) публ.",
                               picture: value.avatarUrl, round: true, verified: value.isVerified)
        case .channel, .invite:
            let route: ChannelAddress = kind == .channel ? .handle(key) : .invitation(key)
            let value: ChatInvitation = try await api.get(route.endpoint)
            let count = value.isChannel ? "подписч." : "участн."
            return CardDetails(title: value.title, detail: "\(value.isChannel ? "Канал" : "Группа") · \(value.membersCount) \(count)",
                               picture: value.avatarUrl, round: true)
        case .profile:
            let result: SearchResults = try await api.get("/api/search?q=" + key + "&limit=6")
            if let group = result.communities?.first(where: { $0.slug.lowercased() == key }) {
                return CardDetails(title: group.title, detail: "Сообщество · \(group.membersCount) участн.",
                                   picture: group.avatarUrl, round: true, verified: group.isVerified, community: true)
            }
            guard let user = result.people?.first(where: { $0.username.lowercased() == key }) else { return fallback }
            return CardDetails(title: user.name, detail: "@" + key, picture: user.avatarUrl, round: true, verified: user.verified)
        case .gift:
            let item: GiftSummary
            do { item = try await api.get("/api/gifts/" + key) }
            catch let failure as API.Failure where failure.status == 404 && UUID(uuidString: key) == nil {
                let design: GiftModelItem = try await api.get("/api/gifts/catalog/" + key)
                return CardDetails(title: design.name, detail: "\(design.priceStars) ★", gift: design.summary)
            }
            return CardDetails(title: item.name ?? "Подарок", detail: [item.serialNumber.map { "#\($0)" }, item.modelName, item.rarity].compactMap { $0 }.joined(separator: " · "), gift: item)
        case .auction:
            let item: Auction = try await api.get("/api/gifts/auctions/" + key)
            let lot = item.lot
            let gift = GiftSummary(id: lot.giftId, name: lot.name, imageUrl: lot.imageUrl, accent: lot.accent, designSlug: lot.designSlug, model: lot.model)
            return CardDetails(title: "\(lot.name) #\(lot.serialNumber)", detail: item.status == "active" ? "От \(item.nextMinBid) ★ · ставок \(item.bidsCount)" : "Аукцион завершён", gift: gift)
        case .release:
            let item: ReleaseInfo = try await api.get("/api/gifts/releases/" + key)
            return CardDetails(title: item.title, detail: "Осталось \(item.giftsLeft) из \(item.totalGifts)", gift: item.design.summary)
        case .organization:
            let org: OrganizationInfo = try await api.get("/api/organizations/\(key)/card")
            return CardDetails(title: org.organization.name, detail: "\(org.membersCount) участн.")
        default: return fallback
        }
    }
}

struct GramLinkCard: View {
    let link: GramLink
    var mine = false
    var title: String?
    @State private var content: CardDetails?
    private var color: Color { mine ? .white : Color(hex: 0x9caaff) }
    var body: some View {
        let item = content ?? link.fallback
        Link(destination: link.url) {
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 4) {
                    Label(item.community ? "Сообщество" : link.heading.name, systemImage: item.community ? "person.3.fill" : link.heading.icon)
                        .font(.gram(12, .bold)).foregroundStyle(color).lineLimit(1)
                    HStack(spacing: 4) {
                        Text(title ?? item.title).font(.gram(15, .semibold)).lineLimit(2)
                        if item.verified { VerifiedMark(size: 13) }
                    }
                    if !item.detail.isEmpty {
                        Text(item.detail).font(.gram(13)).foregroundStyle(.white.opacity(0.78)).lineLimit(2)
                    }
                }.frame(maxWidth: .infinity, alignment: .leading)
                if let gift = item.gift {
                    GiftArt(gift: gift, size: 60).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                } else if let path = item.picture {
                    if item.round {
                        AvatarView(url: path, name: item.title, size: 50)
                    } else {
                        SharedPhotoTile(path: path).frame(width: 60, height: 60)
                            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                    }
                } else if item.round {
                    AvatarView(url: nil, name: item.title, size: 46)
                } else {
                    Image(systemName: link.kind == .external ? "arrow.up.right" : "chevron.right")
                        .font(.caption.bold()).foregroundStyle(color.opacity(0.74))
                }
            }
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 12).padding(.vertical, 9)
            .background(mine ? Color.black.opacity(0.15) : Theme.accent.opacity(0.12))
            .overlay(alignment: .leading) { Rectangle().fill(color).frame(width: 3) }
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("link.card." + String(describing: link.kind))
        .task(id: link) {
            content = nil
            let value = try? await link.details()
            if !Task.isCancelled { content = value }
        }
        .contextMenu { Button("Копировать ссылку") { UIPasteboard.general.url = link.url } }
    }
}

struct LinkedResource: View {
    let link: GramLink
    @State private var chat: Chat?
    @State private var post: Post?
    @State private var gift: GiftSummary?
    @State private var model: GiftModelItem?
    @State private var problem: String?
    @State private var showPurchase = false

    var body: some View {
        Group {
            if let chat { ChatView(chat: chat) }
            else if let post { PostDetailView(post: post) }
            else if let gift { GiftSheet(gift: gift, owner: gift.isOwnedByMe == true) }
            else if let model {
                GiftDetailContainer {
                    VStack(spacing: 16) {
                        GiftArt(gift: model.summary, size: 160)
                        Text(model.name).font(.title2.bold())
                        if let note = model.description { Text(note).multilineTextAlignment(.center) }
                        Button("Выбрать получателя · \(model.priceStars) ★") { showPurchase = true }
                            .buttonStyle(.borderedProminent).disabled(model.soldOut == true)
                    }.padding()
                }.sheet(isPresented: $showPurchase) { GiftBuySheet(model: model, recipient: "") }
            } else if let problem {
                ContentUnavailableView {
                    Label("Не удалось открыть", systemImage: "link")
                } description: { Text(problem) } actions: {
                    Button("Повторить") { Task { await load() } }
                    Button("Открыть на сайте") { UIApplication.shared.open(link.url) }
                }
            } else { ProgressView() }
        }
        .task(id: link) { await load() }
    }

    private func load() async {
        problem = nil
        do {
            switch link.kind {
            case .post: post = try await API.shared.get("/api/feed/" + link.key, as: Post.self)
            case .gift:
                do { gift = try await API.shared.get("/api/gifts/" + link.key, as: GiftSummary.self) }
                catch let failure as API.Failure where failure.status == 404 && UUID(uuidString: link.key) == nil {
                    model = try await API.shared.get("/api/gifts/catalog/" + link.key, as: GiftModelItem.self)
                }
            case .chat:
                chat = try await API.shared.get("/api/chats/\(link.key)/summary", as: Chat.self)
            default: break
            }
        } catch { if !Task.isCancelled { problem = error.localizedDescription } }
    }
}

struct CommunityPage: View {
    let slug: String
    @State private var community: CommunityInfo?
    @State private var posts: [Post] = []
    @State private var composing = false
    @State private var editing = false
    @State private var generation = 0
    @State private var loadingPosts = true
    @State private var showingGifts = Demo.enabled && Demo.screen == "communitygifts"
    @State private var busy = false
    @State private var leaving = false
    @State private var problem: String?
    private var path: String { "/api/communities/" + slug }

    var body: some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                if let info = community {
                    header(info)
                    Divider()
                    if info.isPrivate && !info.isMember {
                        Label("Закрытое сообщество", systemImage: "lock").padding()
                    } else if posts.isEmpty && loadingPosts {
                        ProgressView().padding()
                    } else if posts.isEmpty && problem == nil {
                        Text("Пока нет публикаций").foregroundStyle(Theme.muted).padding()
                    }
                    ForEach(posts) { item in PostView(post: item) }
                } else if problem == nil { ProgressView().padding() }
                if let problem {
                    Text(problem).foregroundStyle(Theme.unread).padding()
                    Button("Повторить") { Task { await load() } }
                }
            }
        }
        .background(Theme.canvas)
        .navigationTitle("Сообщество").navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if community?.editable == true {
                Button { editing = true } label: { Image(systemName: "pencil") }
                    .accessibilityLabel("Настройки сообщества").accessibilityIdentifier("community.edit")
            }
        }
        .sheet(isPresented: $editing) {
            if let community {
                CommunityEditor(item: community) { updated in
                    generation += 1
                    self.community = updated
                    loadingPosts = false
                }
            }
        }
        .navigationDestination(isPresented: Binding(get: { showingGifts && community != nil }, set: { showingGifts = $0 })) {
            if let community { CommunityGifts(info: community) }
        }
        .task(id: slug) { await load() }
        .refreshable { await load() }
        .onReceive(NotificationCenter.default.publisher(for: PostChange.notification)) { event in
            (event.object as? PostChange)?.apply(to: &posts, in: .other)
        }
        .confirmationDialog("Выйти из сообщества?", isPresented: $leaving, titleVisibility: .visible) {
            Button("Выйти", role: .destructive) { Task { await changeMembership(true) } }
        }
        .sheet(isPresented: $composing) {
            ComposeView(communitySlug: community?.slug ?? slug) { post in
                posts.removeAll { $0.id == post.id }
                posts.insert(post, at: 0)
                Task { await load() }
            }
        }
    }

    private func header(_ info: CommunityInfo) -> some View {
        VStack(spacing: 10) {
            if let image = API.shared.media(info.coverUrl) {
                Rectangle().fill(Theme.tile).frame(height: 155)
                    .overlay {
                        AsyncImage(url: image) { phase in
                            if let photo = phase.image { photo.resizable().scaledToFill() }
                        }
                    }.clipped().padding(.horizontal, -16).padding(.bottom, -48)
            }
            AvatarView(url: info.avatarUrl, name: info.title, size: 94)
                .overlay(Circle().stroke(Theme.canvas, lineWidth: 3))
            HStack(spacing: 5) {
                Text(info.title).font(.gram(24, .bold))
                if info.isVerified { VerifiedMark(size: 18) }
            }
            Text("@\(info.slug) · \(info.postsCount) публ.").font(.subheadline).foregroundStyle(Theme.muted)
            if !info.description.isEmpty { RichText(text: info.description) }
            let meta = [info.category,info.location].compactMap { $0 }.filter { !$0.isEmpty }
            if !meta.isEmpty { Text(meta.joined(separator: " · ")).font(.subheadline).foregroundStyle(Theme.muted) }
            if let value = info.websiteUrl, let url = URL(string: value), GramLink(url) != nil {
                Link(url.host ?? value, destination: url).lineLimit(1)
            }
            HStack(spacing: 16) {
                NavigationLink { CommunityMembers(info: info) } label: {
                    Label("\(info.membersCount) участн.", systemImage: "person.2")
                }.accessibilityIdentifier("community.members")
                Button { showingGifts = true } label: { Label("Подарки", systemImage: "gift") }
                    .accessibilityIdentifier("community.gifts")
                ShareLink(item: API.shared.url("/c/" + info.slug)) {
                    Image(systemName: "square.and.arrow.up").frame(width: 32, height: 36)
                }.accessibilityLabel("Поделиться сообществом")
            }
            .font(.subheadline).lineLimit(1).minimumScaleFactor(0.82)
            HStack {
                if info.editable {
                    Button("Написать пост") { composing = true }.buttonStyle(.borderedProminent)
                }
                if !info.isOwner {
                    if info.isMember {
                        Button("Выйти") { leaving = true }.buttonStyle(.bordered)
                    } else if info.isPaid || info.isPrivate {
                        Button("Условия вступления") { UIApplication.shared.open(API.shared.url("/c/" + info.slug)) }
                    } else {
                        Button("Вступить") { Task { await changeMembership(false) } }.buttonStyle(.borderedProminent)
                    }
                }
            }.disabled(busy).buttonBorderShape(.capsule)
        }.padding(.horizontal, 16).padding(.vertical, 16).multilineTextAlignment(.center)
    }

    private func load() async {
        generation += 1
        let request = generation
        loadingPosts = true
        defer { if generation == request { loadingPosts = false } }
        do {
            let item: CommunityInfo = try await API.shared.get(path)
            guard !Task.isCancelled, request == generation else { return }
            community = item
            if item.isPrivate && !item.isMember { posts = [] }
            else {
                let latest: [Post] = try await API.shared.get("/api/communities/" + item.slug + "/posts")
                guard !Task.isCancelled, request == generation else { return }
                posts = latest
            }
            problem = nil
        } catch {
            guard !Task.isCancelled, request == generation else { return }
            if let failure = error as? API.Failure, [403,404].contains(failure.status) {
                posts = []
                community = nil
            }
            problem = error.localizedDescription
        }
    }

    private func changeMembership(_ leave: Bool) async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            if leave {
                community = try await API.shared.delete(path + "/leave", as: CommunityInfo.self)
                if community?.isPrivate == true { posts = [] }
            }
            else { community = try await API.shared.post(path + "/join", as: CommunityInfo.self) }
            await load()
        } catch { problem = error.localizedDescription }
    }
}

struct CommunityRow: View {
    let slug: String
    let title: String
    let picture: String?
    let count: Int
    let verified: Bool
    var body: some View {
        HStack(spacing: 12) {
            AvatarView(url: picture, name: title, size: 46)
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 5) {
                    Text(title).font(.gram(16, .semibold)).lineLimit(1)
                    if verified { VerifiedMark(size: 14) }
                }
                Text("@\(slug) · \(count) участн.").font(.gram(14)).foregroundStyle(Theme.muted)
            }
        }
        .rowLink(optional: GramLink(API.shared.url("/c/" + slug)))
    }
}

struct CommunityDirectory: View {
    @State private var communities: [CommunityInfo] = []
    @State private var query = ""
    @State private var creating = Demo.enabled && Demo.screen == "newcommunity"
    @State private var newAddress: URL?
    @State private var loaded = false
    @State private var problem: String?
    @State private var mine = false
    @Environment(\.openURL) private var openURL

    private var results: [CommunityInfo] {
        communities.filter { item in
            (!mine || item.isMember || item.isOwner) && (query.isEmpty ||
                item.title.localizedCaseInsensitiveContains(query) ||
                ("@" + item.slug).localizedCaseInsensitiveContains(query))
        }
    }

    var body: some View {
        List {
            SearchField(text: $query, prompt: "Название или адрес").plainRow()
            Picker("Показывать", selection: $mine) {
                Text("Все").tag(false)
                Text("Мои").tag(true)
            }.pickerStyle(.segmented).listRowBackground(Theme.canvas)
            if let problem {
                Text(problem).foregroundStyle(Theme.unread)
                Button("Повторить") { Task { await load() } }
            } else if !loaded { ProgressView() }
            else if results.isEmpty { Text("Нет сообществ").foregroundStyle(Theme.muted) }
            ForEach(results) { item in
                CommunityRow(slug: item.slug, title: item.title, picture: item.avatarUrl,
                             count: item.membersCount, verified: item.isVerified).listRowBackground(Theme.canvas)
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(Theme.canvas)
        .navigationTitle("Сообщества")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            Button { creating = true } label: { Image(systemName: "plus") }
                .accessibilityLabel("Создать сообщество").accessibilityIdentifier("community.new")
        }
        .sheet(isPresented: $creating, onDismiss: {
            if let newAddress { openURL(newAddress); self.newAddress = nil }
        }) {
            CommunityCreator { item in
                creating = false
                communities.removeAll { $0.id == item.id }
                communities.insert(item, at: 0)
                newAddress = API.shared.url("/c/" + item.slug)
            }
        }
        .task { await load() }
        .refreshable { await load() }
    }

    private func load() async {
        do {
            communities = try await API.shared.get("/api/communities")
            problem = nil
            loaded = true
        } catch { if !Task.isCancelled { problem = error.localizedDescription } }
    }
}

private struct CommunityCreator: View {
    struct Request: Encodable {
        let title: String
        let slug: String
        let description: String
        let isPrivate: Bool
    }
    let complete: (CommunityInfo) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var title = ""
    @State private var address = ""
    @State private var about = ""
    @State private var closed = false
    @State private var available: ChannelAvailability?
    @State private var checkingFailed = false
    @State private var saving = false
    @State private var problem: String?
    private var name: String { title.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var validSlug: Bool {
        address.range(of: #"\A[a-z][a-z0-9_]{2,31}\z"#, options: .regularExpression) != nil
    }
    private var ready: Bool {
        !saving && validSlug && !name.isEmpty && name.unicodeScalars.count <= 100 && about.unicodeScalars.count <= 500 &&
        ((available?.slug == address && available?.available == true) || checkingFailed)
    }
    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Название", text: $title).accessibilityIdentifier("community.title")
                    TextField("Описание", text: $about, axis: .vertical).lineLimit(2...5)
                } footer: {
                    if name.unicodeScalars.count > 100 || about.unicodeScalars.count > 500 {
                        Text("До 100 символов в названии и 500 в описании.").foregroundStyle(Theme.unread)
                    }
                }
                Section {
                    HStack(spacing: 0) {
                        Text("imlarp.xyz/c/").foregroundStyle(Theme.muted)
                        TextField("адрес", text: $address).keyboardType(.asciiCapable).accessibilityIdentifier("community.address")
                            .textInputAutocapitalization(.never).autocorrectionDisabled()
                            .onChange(of: address) { _, value in address = value.lowercased() }
                    }
                    Toggle("Закрытое сообщество", isOn: $closed)
                } header: { Text("Адрес и доступ") } footer: {
                    if !validSlug { Text("От 3 до 32 знаков. Начните с латинской буквы. Можно добавить цифры и подчёркивание.") }
                    else if checkingFailed { Text("Сервер проверит адрес при создании.") }
                    else if let available, available.slug == address {
                        Text(available.available ? "Адрес свободен" : "Адрес занят").foregroundStyle(available.available ? Theme.online : Theme.unread)
                    } else { Text("Проверяем адрес…") }
                }
                if let problem { Text(problem).foregroundStyle(Theme.unread) }
            }
            .disabled(saving)
            .navigationTitle("Новое сообщество").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Отмена") { dismiss() }.disabled(saving) }
                ToolbarItem(placement: .confirmationAction) { Button("Создать") { Task { await save() } }.disabled(!ready).accessibilityIdentifier("community.save") }
            }
            .task(id: address) {
                let key = address
                available = nil
                checkingFailed = false
                guard validSlug else { return }
                do {
                    try await Task.sleep(for: .milliseconds(350))
                    let value: ChannelAvailability = try await API.shared.get("/api/communities/slug-available?slug=" + key)
                    if !Task.isCancelled && key == address { available = value }
                } catch { if !Task.isCancelled { checkingFailed = true } }
            }
        }.interactiveDismissDisabled(saving)
    }
    private func save() async {
        guard ready else { return }
        saving = true
        defer { saving = false }
        do {
            let input = Request(title: name, slug: address, description: about, isPrivate: closed)
            complete(try await API.shared.post("/api/communities", input, as: CommunityInfo.self))
        } catch { problem = error.localizedDescription }
    }
}
