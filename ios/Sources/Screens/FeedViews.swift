import SwiftUI
import PhotosUI
import UIKit

struct Trend: Codable, Hashable { var tag: String; var postsCount: Int? }
struct SearchResults: Codable { var people: [User]?; var tags: [Trend]? }

/// A list of posts opened from a hashtag, as the website's /tag page.
struct TagRoute: Hashable { let tag: String }

/// Where post screens lead, declared at the root of each stack that shows posts.
struct PostDestinations: ViewModifier {
    func body(content: Content) -> some View {
        content
            .navigationDestination(for: Post.self) { PostDetailView(post: $0) }
            .navigationDestination(for: TagRoute.self) { PostListView(title: "#\($0.tag)", source: "/api/feed?hashtag=\($0.tag.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? $0.tag)") }
    }
}

/// «Главная»: the feed, «Для вас» and «Подписки» as in the Android app, and the composer.
struct FeedView: View {
    @State private var mode = "for_you"
    @State private var loadedMode: String?
    @State private var refreshID = UUID()
    @State private var posts: [Post] = []
    @State private var problem: String?
    @State private var composing = false
    @State private var hidden: FeedFilter?
    @State private var restoring = false

    var body: some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                RootHeader(title: "Главная") {
                    GlassIconButton(systemName: "square.and.pencil", label: "Новая публикация") { composing = true }
                }
                StoriesBar()
                FeedTabs(mode: $mode).padding(.bottom, 4)
                if let problem {
                    VStack(spacing: 12) {
                        Text(problem).multilineTextAlignment(.center).foregroundStyle(Theme.muted)
                        Button("Повторить") { Task { await load() } }.buttonStyle(.bordered)
                    }.padding(24)
                }
                if loadedMode != mode {
                    if problem == nil { ProgressView().padding(40) }
                } else if posts.isEmpty && problem == nil {
                    Text(mode == "following" ? "Подпишитесь на людей, и их публикации появятся здесь." : "Пока пусто.")
                        .foregroundStyle(Theme.muted).multilineTextAlignment(.center).padding(32)
                } else {
                    ForEach(posts) { post in
                        PostView(post: post, inFeed: true)
                    }
                }
                TabBarClearance()
            }
        }
        .background(Theme.canvas)
        .navigationTitle("Главная")
        .rootScreen()
        .navigationDestination(for: String.self) { ProfileView(username: $0) }
        .modifier(PostDestinations())
        .sheet(isPresented: $composing) {
            ComposeView { post in posts.insert(post, at: 0) }
        }
        .refreshable { await load() }
        .task(id: mode) { await load() }
        .onReceive(NotificationCenter.default.publisher(for: PostChange.notification)) { event in
            guard let change = event.object as? PostChange else { return }
            change.apply(to: &posts, in: .feed)
            switch change {
            case .hidden(let rule):
                refreshID = UUID()
                hidden = rule
            case .restored:
                Task { await load() }
            default: break
            }
        }
        .overlay(alignment: .bottom) {
            if let hidden {
                HStack(spacing: 12) {
                    Text(hidden.scope == "post" ? "Публикация скрыта" : "Посты автора скрыты")
                    Spacer(minLength: 0)
                    Button("Отменить") { Task { await restore(hidden) } }.disabled(restoring)
                    Button { self.hidden = nil } label: { Image(systemName: "xmark").frame(width: 28, height: 44) }
                        .accessibilityLabel("Закрыть")
                }
                .font(.gram(14, .semibold)).padding(.horizontal, 14).padding(.vertical, 3)
                .background(Theme.tile, in: RoundedRectangle(cornerRadius: 18)).padding(.horizontal, 12)
                .padding(.bottom, 84)
            }
        }
    }

    private func restore(_ rule: FeedFilter) async {
        restoring = true
        defer { restoring = false }
        do {
            try await API.shared.delete("/api/feed/suppressions/\(rule.scope)/\(rule.id)")
            if hidden == rule { hidden = nil }
            PostChange.restored.publish()
        } catch { problem = error.localizedDescription }
    }

    private func load() async {
        let id = UUID()
        refreshID = id
        let requestedMode = mode
        problem = nil
        do {
            let result = try await API.shared.get("/api/feed?mode=\(requestedMode)", as: [Post].self)
            guard !Task.isCancelled, id == refreshID, requestedMode == mode else { return }
            posts = result
            loadedMode = requestedMode
        } catch {
            guard !Task.isCancelled, id == refreshID, requestedMode == mode else { return }
            problem = error.localizedDescription
        }
    }
}

/// «Для вас» and «Подписки» as Android's tab row: two labels, an accent bar under the open one.
struct FeedTabs: View {
    @Binding var mode: String
    @Namespace private var bar
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        HStack(spacing: 0) {
            tab("Для вас", "for_you")
            tab("Подписки", "following")
        }
        .overlay(alignment: .bottom) { Theme.line.frame(height: 0.5) }
    }

    private func tab(_ title: String, _ value: String) -> some View {
        Button {
            withAnimation(reduceMotion ? nil : .spring(response: 0.35, dampingFraction: 0.85)) { mode = value }
        } label: {
            VStack(spacing: 8) {
                Text(title).font(.gram(15, .semibold))
                    .foregroundStyle(mode == value ? Color.white : Theme.muted)
                ZStack {
                    Color.clear.frame(height: 3)
                    if mode == value {
                        Capsule().fill(Theme.accent).frame(width: 44, height: 3)
                            .matchedGeometryEffect(id: "bar", in: bar)
                    }
                }
            }
            .frame(maxWidth: .infinity, minHeight: 44, alignment: .bottom)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(mode == value ? .isSelected : [])
    }
}

/// A list of posts from one API source: a hashtag, a search, the bookmarks.
struct PostListView: View {
    let title: String
    let source: String
    @State private var posts: [Post] = []
    @State private var loaded = false

    var body: some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                if loaded && posts.isEmpty { Text("Публикаций нет.").foregroundStyle(Theme.muted).padding(32) }
                ForEach(posts) { post in
                    PostView(post: post)
                }
            }
        }
        .background(Theme.canvas)
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
        .onReceive(NotificationCenter.default.publisher(for: PostChange.notification)) { event in
            (event.object as? PostChange)?.apply(to: &posts, in: source == "/api/feed/bookmarks" ? .saved : .other)
        }
        .refreshable { await load() }
        .task { await load() }
    }

    private func load() async {
        posts = (try? await API.shared.get(source, as: [Post].self)) ?? posts
        loaded = true
    }
}

/// Post text where #hashtags and @mentions open their pages, as links on the website do.
struct RichText: View {
    let text: String
    var size: CGFloat = 16

    var body: some View {
        Text(attributed)
            .font(.gram(size))
            .tint(Theme.accent)
    }

    private var attributed: AttributedString {
        var result = AttributedString()
        let words = text.split(separator: " ", omittingEmptySubsequences: false)
        for (index, word) in words.enumerated() {
            var piece = AttributedString(String(word))
            let clean = word.trimmingCharacters(in: .punctuationCharacters.subtracting(CharacterSet(charactersIn: "#@_")))
            if clean.count > 1, clean.hasPrefix("#") || clean.hasPrefix("@") {
                let name = String(clean.dropFirst())
                let path = clean.hasPrefix("#") ? "/tag/\(name)" : "/u/\(name)"
                if let encoded = name.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed), !encoded.isEmpty {
                    piece.link = API.shared.url(path.replacingOccurrences(of: name, with: encoded))
                    piece.foregroundColor = Theme.accent
                }
            }
            result += piece
            if index < words.count - 1 { result += AttributedString(" ") }
        }
        return result
    }
}

/// A post with its comments and the reply field, as the website's /post page.
struct PostDetailView: View {
    @State var post: Post
    @Environment(\.dismiss) private var dismiss
    @State private var comments: [Comment] = []
    @State private var draft = ""
    @State private var replyTo: Comment?
    @State private var problem: String?
    @State private var sending = false
    @FocusState private var typing: Bool

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                PostView(post: post, linked: false)
                Text("Комментарии").font(.gram(15, .semibold)).foregroundStyle(Theme.muted)
                    .padding(.horizontal, 16).padding(.top, 14).padding(.bottom, 4)
                if comments.isEmpty {
                    Text("Будьте первым, кто ответит.").foregroundStyle(Theme.muted).padding(16)
                }
                ForEach(comments) { comment in
                    CommentRow(comment: comment, nested: comment.parentId != nil) { fresh in
                        if let index = comments.firstIndex(where: { $0.id == fresh.id }) { comments[index] = fresh }
                    }
                    .contextMenu {
                        Button { replyTo = comment; typing = true } label: { Label("Ответить", systemImage: "arrowshape.turn.up.left") }
                        Button { UIPasteboard.general.string = comment.content } label: { Label("Копировать", systemImage: "doc.on.doc") }
                        if comment.canDelete == true {
                            Button(role: .destructive) { Task { await remove(comment) } } label: { Label("Удалить", systemImage: "trash") }
                        }
                    }
                }
                Color.clear.frame(height: 12)
            }
        }
        .scrollDismissesKeyboard(.interactively)
        .background(Theme.canvas)
        .navigationTitle("Публикация")
        .navigationBarTitleDisplayMode(.inline)
        .safeAreaInset(edge: .bottom) { composer }
        .onReceive(NotificationCenter.default.publisher(for: PostChange.notification)) { event in
            guard let change = event.object as? PostChange else { return }
            var snapshot = [post]
            change.apply(to: &snapshot, in: .other)
            if let current = snapshot.first { post = current } else { dismiss() }
        }
        .task(id: post.id) {
            try? await Task.sleep(for: .milliseconds(750))
            guard !Task.isCancelled, !Demo.enabled else { return }
            if let read = try? await API.shared.post("/api/feed/\(post.id)/view", as: PostRead.self) {
                PostChange.viewed(post.id, read.viewsCount).publish()
            }
        }
        .refreshable { await load() }
        .task { await load() }
    }

    private var composer: some View {
        VStack(spacing: 6) {
            if let problem {
                Text(problem).font(.footnote).foregroundStyle(Theme.unread).onTapGesture { self.problem = nil }
            }
            if let replyTo {
                HStack {
                    Text("Ответ \(replyTo.author?.name ?? "")").font(.gram(13, .semibold)).foregroundStyle(Theme.accent)
                    Spacer()
                    Button { self.replyTo = nil } label: { Image(systemName: "xmark").font(.gram(12, .bold)) }.buttonStyle(.plain)
                }
                .padding(.horizontal, 14)
            }
            HStack(alignment: .bottom, spacing: 8) {
                TextField("Комментарий", text: $draft, axis: .vertical)
                    .focused($typing)
                    .lineLimit(1...4)
                    .padding(.horizontal, 16).padding(.vertical, 11)
                    .glass(RoundedRectangle(cornerRadius: 22, style: .continuous))
                let empty = draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                Button { Task { await send() } } label: {
                    Image(systemName: "arrow.up").font(.gram(18, .bold))
                        .frame(width: 44, height: 44)
                        .background(empty ? Color.clear : Theme.accent, in: Circle())
                        .glassCircle()
                }
                .buttonStyle(.plain)
                .disabled(empty || sending)
                .accessibilityLabel("Отправить комментарий")
            }
        }
        .padding(.horizontal, 10).padding(.bottom, 6)
    }

    private func load() async {
        do {
            let path = "/api/feed/\(post.id)"
            if !Demo.enabled {
                let fresh = try await API.shared.get(path, as: Post.self)
                PostChange.updated(fresh).publish()
            }
            comments = try await API.shared.get(path + "/comments", as: [Comment].self)
            problem = nil
        } catch { if !Task.isCancelled { problem = error.localizedDescription } }
    }

    private func send() async {
        let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        sending = true
        defer { sending = false }
        do {
            _ = try await API.shared.post("/api/feed/\(post.id)/comments", CommentInput(content: text, parentId: replyTo?.id), as: Comment.self)
            draft = ""
            replyTo = nil
            await load()
        } catch { problem = error.localizedDescription }
    }

    private func remove(_ comment: Comment) async {
        do {
            try await API.shared.delete("/api/feed/\(post.id)/comments/\(comment.id)")
            comments.removeAll { $0.id == comment.id }
        } catch { problem = error.localizedDescription }
    }
}

struct CommentRow: View {
    let comment: Comment
    var nested = false
    var changed: (Comment) -> Void

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            AvatarView(url: comment.author?.avatarUrl, name: comment.author?.name ?? "?", size: nested ? 28 : 34)
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    NameLine(user: comment.author, size: 14, weight: .semibold)
                    Text(DateText.short(comment.createdAt)).font(.gram(12)).foregroundStyle(Theme.muted)
                }
                RichText(text: comment.content, size: 15)
            }
            Spacer()
            Button {
                Task {
                    if let fresh = try? await API.shared.post("/api/feed/\(comment.postId ?? "")/comments/\(comment.id)/like", as: Comment.self) {
                        changed(fresh)
                    }
                }
            } label: {
                VStack(spacing: 1) {
                    Image(systemName: comment.likedByMe == true ? "heart.fill" : "heart")
                        .foregroundStyle(comment.likedByMe == true ? Theme.unread : Theme.muted)
                    if let likes = comment.likesCount, likes > 0 {
                        Text("\(likes)").font(.gram(11)).foregroundStyle(Theme.muted)
                    }
                }
                .font(.gram(14))
                .frame(width: 32)
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 16).padding(.vertical, 8)
        .padding(.leading, nested ? 34 : 0)
    }
}

/// «Новая публикация»: text and up to four pictures, uploaded first as the website does.
struct ComposeView: View {
    /// Set to write on this person's wall instead of the feed.
    var wallUsername: String? = nil
    let posted: (Post) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var text = ""
    @State private var items: [PhotosPickerItem] = []
    @State private var previews: [UIImage] = []
    @State private var uploaded: [String] = []
    @State private var preparing = false
    @State private var options: [String] = []
    @State private var duration = 1
    @State private var sensitive = false
    @State private var publicationKey = UUID().uuidString
    @State private var previousPayload: PostInput?
    @EnvironmentObject private var session: Session
    @State private var problem: String?
    @State private var sending = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    TextField("Что нового?", text: $text, axis: .vertical)
                        .lineLimit(4...14)
                        .font(.gram(17))
                        .padding(14)
                        .background(Theme.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                    if !previews.isEmpty {
                        ScrollView(.horizontal) {
                            HStack(spacing: 8) {
                                ForEach(Array(previews.enumerated()), id: \.offset) { _, image in
                                    Image(uiImage: image).resizable().scaledToFill()
                                        .frame(width: 110, height: 110).clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                                }
                            }
                        }
                    }
                    PhotosPicker(selection: $items, maxSelectionCount: session.me?.isPremium == true ? 10 : 4, matching: .images) {
                        Label(previews.isEmpty ? "Добавить фото" : "Изменить фото", systemImage: "photo.on.rectangle")
                            .font(.gram(15, .semibold))
                            .padding(.horizontal, 16).frame(height: 40)
                            .glassCapsule(interactive: true)
                    }
                    .buttonStyle(.plain)
                    if preparing { ProgressView("Подготовка фотографий") }
                    if !previews.isEmpty {
                        Toggle("Скрывать фото под отметкой 18+", isOn: $sensitive)
                        Button("Убрать фото", role: .destructive) { items = [] }
                    }
                    pollBuilder
                    if let problem { Text(problem).foregroundStyle(Theme.unread) }
                }
                .padding(16)
            }
            .disabled(sending).interactiveDismissDisabled(sending)
            .background(Theme.canvas)
            .navigationTitle(wallUsername == nil ? "Новая публикация" : "Запись на стене")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { Button("Отмена") { dismiss() }.disabled(sending) }
                ToolbarItem(placement: .topBarTrailing) {
                    Button { Task { await publish() } } label: {
                        if sending { ProgressView() } else { Text("Опубликовать").bold() }
                    }
                    .disabled(!ready)
                }
            }
            .task(id: items) {
                let selection = items
                previews = []
                uploaded = []
                preparing = !selection.isEmpty
                var images: [UIImage] = []
                for item in selection {
                    let data = try? await item.loadTransferable(type: Data.self)
                    guard !Task.isCancelled else { return }
                    guard let data, let image = UIImage(data: data) else {
                        problem = "Не удалось открыть фотографию. Выберите фото заново."
                        items = []
                        return
                    }
                    images.append(image)
                }
                guard !Task.isCancelled else { return }
                previews = images
                preparing = false
                if !images.isEmpty { problem = nil }
            }
        }
        .preferredColorScheme(.dark)
    }

    private var answers: [String] { options.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) } }
    private var ready: Bool {
        guard !sending && !preparing && items.count == previews.count else { return false }
        let blank = text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        if options.isEmpty { return !blank || !previews.isEmpty }
        return !blank && answers.allSatisfy { !$0.isEmpty && $0.unicodeScalars.count <= 60 } &&
            Set(answers.map { $0.lowercased() }).count == answers.count
    }

    @ViewBuilder private var pollBuilder: some View {
        if options.isEmpty {
            Button { options = ["", ""] } label: { Label("Добавить опрос", systemImage: "chart.bar") }
        } else {
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    Text("Варианты ответа").font(.gram(16, .semibold))
                    Spacer()
                    Button("Убрать", role: .destructive) { options = [] }
                }
                ForEach(options.indices, id: \.self) { i in
                    HStack {
                        TextField("Вариант \(i+1)", text: Binding(
                            get: { options.indices.contains(i) ? options[i] : "" },
                            set: { if options.indices.contains(i) { options[i] = $0 } }
                        )).padding(12).background(Theme.tile, in: RoundedRectangle(cornerRadius: 12))
                        if options.count > 2 {
                            Button { options.remove(at: i) } label: { Image(systemName: "minus.circle") }
                                .accessibilityLabel("Убрать вариант \(i+1)")
                        }
                    }
                }
                if options.count < 4 { Button("Ещё вариант") { options.append("") } }
                Text("Вопрос напишите в тексте поста. Нужно от 2 до 4 разных ответов, до 60 символов каждый.")
                    .font(.gram(13)).foregroundStyle(Theme.muted)
                Picker("Срок опроса", selection: $duration) {
                    Text("1 день").tag(1)
                    Text("3 дня").tag(3)
                    Text("7 дней").tag(7)
                }.pickerStyle(.segmented)
            }.padding(14).background(Theme.surface, in: RoundedRectangle(cornerRadius: 18))
        }
    }

    private func publish() async {
        guard ready else { return }
        sending = true
        defer { sending = false }
        do {
            for image in previews.dropFirst(uploaded.count) {
                guard let data = image.jpegData(compressionQuality: 0.86) else {
                    throw API.Failure(status: 0, message: "Не удалось подготовить фотографию.")
                }
                let result = try await API.shared.upload("/api/feed/media", file: data, name: "photo.jpg", mime: "image/jpeg", as: Uploaded.self)
                uploaded.append(result.url)
            }
            var payload = PostInput(content: text.trimmingCharacters(in: .whitespacesAndNewlines),
                                    imageUrls: uploaded.isEmpty ? nil : uploaded, wallUsername: wallUsername,
                                    pollOptions: options.isEmpty ? nil : answers, pollDurationDays: options.isEmpty ? nil : duration,
                                    sensitive: sensitive && !uploaded.isEmpty)
            // Same content after a lost response must use the same client_post_id.
            if let previousPayload, previousPayload != payload { publicationKey = UUID().uuidString }
            previousPayload = payload
            payload.clientPostId = publicationKey
            let post = try await API.shared.post("/api/feed", payload, as: Post.self)
            posted(post)
            dismiss()
        } catch { problem = error.localizedDescription }
    }
}

/// «Обзор»: search at the top, trends that open their hashtag, people from the search.
struct ExploreView: View {
    @State private var query = ""
    @State private var trends: [Trend] = []
    @State private var people: [User] = []
    @State private var tags: [Trend] = []

    var body: some View {
        List {
            RootHeader(title: "Обзор").headerRow()
            SearchField(text: $query, prompt: "Люди, сообщества, теги").plainRow()
            if query.isEmpty {
                Section("Актуальное") {
                    ForEach(trends, id: \.tag) { trend in
                        trendRow(trend).rowLink(TagRoute(tag: trend.tag)).listRowBackground(Theme.canvas)
                    }
                }
            } else {
                if !people.isEmpty {
                    Section("Люди") {
                        ForEach(people) { person in
                            PersonRow(user: person).rowLink(person.username).listRowBackground(Theme.canvas)
                        }
                    }
                }
                if !tags.isEmpty {
                    Section("Теги") {
                        ForEach(tags, id: \.tag) { trend in
                            trendRow(trend).rowLink(TagRoute(tag: trend.tag)).listRowBackground(Theme.canvas)
                        }
                    }
                }
                if query.count >= 2 {
                    Label("Публикации со словами «\(query)»", systemImage: "text.magnifyingglass")
                        .rowLink(SearchPostsRoute(query: query))
                        .listRowBackground(Theme.canvas)
                }
            }
            TabBarClearance().listRowBackground(Color.clear).listRowSeparator(.hidden)
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .scrollDismissesKeyboard(.immediately)
        .background(Theme.canvas)
        .navigationTitle("Обзор")
        .rootScreen()
        .navigationDestination(for: String.self) { ProfileView(username: $0) }
        .navigationDestination(for: SearchPostsRoute.self) { route in
            PostListView(title: route.query, source: "/api/feed?q=\(route.query.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? route.query)")
        }
        .modifier(PostDestinations())
        .task { trends = (try? await API.shared.get("/api/trends?limit=20", as: [Trend].self)) ?? [] }
        .task(id: query) {
            guard query.count >= 2 else { people = []; tags = []; return }
            try? await Task.sleep(nanoseconds: 300_000_000)
            let encoded = query.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? query
            let found = try? await API.shared.get("/api/search?q=\(encoded)&limit=20", as: SearchResults.self)
            people = found?.people ?? []
            tags = found?.tags ?? []
        }
    }

    private func trendRow(_ trend: Trend) -> some View {
        HStack {
            Text("#\(trend.tag)").font(.gram(16, .semibold))
            Spacer()
            Text("\(trend.postsCount ?? 0) публ.").foregroundStyle(Theme.muted)
        }
    }
}

struct SearchPostsRoute: Hashable { let query: String }

struct PersonRow: View {
    let user: User
    var subtitle: String?
    var body: some View {
        HStack(spacing: 12) {
            AvatarView(url: user.avatarUrl, name: user.name, size: 46, online: user.isOnline == true)
            VStack(alignment: .leading, spacing: 2) {
                NameLine(user: user)
                Text(subtitle ?? "@\(user.username)").font(.gram(14))
                    .foregroundStyle(user.isOnline == true && subtitle == nil ? Theme.accent : Theme.muted)
            }
        }
        .padding(.vertical, 2)
    }
}

/// Read state changes on a deliberate tap, not when the horizontal pager preloads a tab.
extension Notification.Name {
    static let gramNotificationMute = Notification.Name("gram.alerts.mute")
}
struct NotificationsView: View {
    @EnvironmentObject private var session: Session
    @State private var items: [NotificationItem] = []
    @State private var problem: String?
    @State private var cursor: String?
    @State private var loading = false
    @State private var more = false
    @State private var loaded = false
    @State private var generation = 0
    @State private var destinationChat: Chat?
    @State private var destinationPost: Post?
    @State private var profile: String?
    @State private var muting: User?
    @State private var opening = false

    var body: some View {
        List {
            RootHeader(title: "Уведомления") {
                GlassIconButton(systemName: "checkmark.circle", label: "Прочитать все") { Task { await readAll() } }
            }
            .headerRow()
            if let problem { Text(problem).foregroundStyle(Theme.unread).listRowBackground(Color.clear) }
            if !loaded && problem == nil { ProgressView().listRowBackground(Color.clear) }
            if loaded && items.isEmpty && problem == nil {
                Text("Уведомлений пока нет.").foregroundStyle(Theme.muted).listRowBackground(Color.clear)
            }
            ForEach(items) { item in
                HStack(alignment: .top, spacing: 12) {
                    if let actor = item.actor {
                        AvatarView(url: actor.avatarUrl, name: actor.name, size: 44)
                            .overlay(alignment: .bottomTrailing) {
                                Image(systemName: icon(item.kind)).font(.gram(10, .bold)).foregroundStyle(.white)
                                    .frame(width: 20, height: 20).background(Theme.accent, in: Circle())
                                    .overlay(Circle().stroke(Theme.canvas, lineWidth: 2))
                                    .offset(x: 3, y: 3)
                            }
                    } else {
                        Image(systemName: icon(item.kind)).font(.gram(20)).frame(width: 44, height: 44).background(Theme.surface, in: Circle())
                    }
                    VStack(alignment: .leading, spacing: 3) {
                        Text(item.text ?? item.message ?? item.actor?.name ?? "Уведомление").font(.gram(15))
                        Text(DateText.short(item.createdAt)).font(.gram(13)).foregroundStyle(Theme.muted)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
                .onTapGesture { Task { await open(item) } }
                .accessibilityAddTraits(.isButton)
                .accessibilityAction { Task { await open(item) } }
                .listRowBackground(item.isRead == false ? Theme.accent.opacity(0.08) : Theme.canvas)
                .contextMenu {
                    if item.isRead != true {
                        Button { Task { await read(item) } } label: { Label("Отметить прочитанным", systemImage: "checkmark") }
                    }
                    if let actor = item.actor, actor.id != session.me?.id {
                        Button { profile = actor.username } label: { Label("Открыть профиль", systemImage: "person") }
                        Button { muting = actor } label: { Label("Не уведомлять об авторе", systemImage: "bell.slash") }
                    }
                    Button(role: .destructive) { Task { await remove(item) } } label: { Label("Удалить", systemImage: "trash") }
                }
            }
            if cursor != nil {
                Button { Task { await older() } } label: {
                    if more { ProgressView() } else { Text("Показать раньше") }
                }
                .disabled(more || loading).listRowBackground(Theme.canvas)
            }
            TabBarClearance().listRowBackground(Color.clear).listRowSeparator(.hidden)
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(Theme.canvas)
        .navigationTitle("Уведомления")
        .rootScreen()
        .modifier(PostDestinations())
        .navigationDestination(for: String.self) { ProfileView(username: $0) }
        .navigationDestination(item: $profile) { ProfileView(username: $0) }
        .navigationDestination(item: $destinationPost) { PostDetailView(post: $0) }
        .navigationDestination(item: $destinationChat) { ChatView(chat: $0) }
        .onReceive(NotificationCenter.default.publisher(for: .gramNotificationMute)) { _ in
            generation += 1
            Task { await load(reset: true) }
        }
        .confirmationDialog("Отключить уведомления об авторе? Вернуть их можно в профиле.", isPresented: Binding(get: { muting != nil }, set: { if !$0 { muting = nil } }), titleVisibility: .visible, presenting: muting) { actor in
            Button("Отключить для @" + actor.username) { Task { await mute(actor) } }
        }
        .refreshable { await load(reset: true) }
        .task { await poll() }
    }

    private func icon(_ kind: String?) -> String {
        switch kind ?? "" {
        case let value where value.contains("like"): "heart.fill"
        case let value where value.contains("comment"): "bubble.left.fill"
        case let value where value.contains("follow"): "person.fill.badge.plus"
        case let value where value.contains("gift"): "gift.fill"
        default: "bell.fill"
        }
    }

    private func poll() async {
        while !Task.isCancelled {
            await load()
            try? await Task.sleep(nanoseconds: 20_000_000_000)
        }
    }

    private func load(reset: Bool = false) async {
        if (loading || more) && !reset { return }
        generation += 1
        let version = generation
        loading = true
        defer { if version == generation { loading = false } }
        do {
            async let total = API.shared.get("/api/notifications/unread-count", as: AlertCount.self)
            let page = try await API.shared.get("/api/notifications/page?limit=50", as: AlertsPage.self)
            let count = try await total
            guard version == generation && !Task.isCancelled else { return }
            if reset || items.count <= 50 || page.nextCursor == nil {
                items = page.items
                cursor = page.nextCursor
            } else {
                let fresh = Set(page.items.map(\.id))
                if let anchor = page.items.last, let end = items.firstIndex(where: { $0.id == anchor.id }) {
                    items = page.items + items.dropFirst(end + 1).filter { !fresh.contains($0.id) }
                } else {
                    items = page.items
                    cursor = page.nextCursor
                }
            }
            session.unreadAlerts = count.unreadCount
            loaded = true
            problem = nil
        } catch { if !Task.isCancelled && version == generation { problem = error.localizedDescription } }
    }

    private func older() async {
        guard !loading && !more, let cursor, let key = cursor.addingPercentEncoding(withAllowedCharacters: .alphanumerics) else { return }
        more = true
        let version = generation
        defer { more = false }
        do {
            let page = try await API.shared.get("/api/notifications/page?limit=50&cursor=\(key)", as: AlertsPage.self)
            guard version == generation else { return }
            let known = Set(items.map(\.id))
            items += page.items.filter { !known.contains($0.id) }
            self.cursor = page.nextCursor
            problem = nil
        } catch { problem = error.localizedDescription }
    }

    private func open(_ item: NotificationItem) async {
        guard !opening else { return }
        opening = true
        defer { opening = false }
        if item.isRead != true { await read(item) }
        do {
            if let id = item.entityId, item.kind == "message" {
                let chats = try await API.shared.get("/api/chats", as: [Chat].self)
                destinationChat = chats.first { $0.id == id }
                if destinationChat == nil { problem = "Чат больше недоступен" }
            } else if let id = item.entityId, item.kind == "like" || item.kind == "comment" {
                guard UUID(uuidString: id) != nil || Demo.enabled else { return }
                if Demo.enabled { destinationPost = try await API.shared.get("/api/feed", as: [Post].self).first { $0.id == id } }
                else { destinationPost = try await API.shared.get("/api/feed/\(id)", as: Post.self) }
            } else { profile = item.actor?.username }
        } catch { problem = error.localizedDescription }
    }

    private func read(_ item: NotificationItem) async {
        do {
            _ = try await API.shared.post("/api/notifications/\(item.id)/read", as: Ignored.self)
            generation += 1
            loading = false
            if let i = items.firstIndex(where: { $0.id == item.id }), items[i].isRead != true {
                items[i].isRead = true
                session.unreadAlerts = max(0, session.unreadAlerts - 1)
            }
        } catch { problem = error.localizedDescription }
    }

    private func mute(_ author: User) async {
        do {
            _ = try await API.shared.put("/api/users/\(author.username)/notification-mute", Empty(), as: Ignored.self)
            NotificationCenter.default.post(name: .gramNotificationMute, object: author.username)
        } catch { problem = error.localizedDescription }
    }

    private func readAll() async {
        do {
            _ = try await API.shared.post("/api/notifications/read-all", as: Ignored.self)
            for i in items.indices { items[i].isRead = true }
            session.unreadAlerts = 0
            await load(reset: true)
        } catch { problem = error.localizedDescription }
    }

    private func remove(_ item: NotificationItem) async {
        do {
            try await API.shared.delete("/api/notifications/\(item.id)")
            generation += 1
            loading = false
            if item.isRead == false { session.unreadAlerts = max(0, session.unreadAlerts - 1) }
            items.removeAll { $0.id == item.id }
        } catch { problem = error.localizedDescription }
    }
}

/// «Контакты»: the people you follow, as on the website and in the app.
struct ContactsView: View {
    @EnvironmentObject private var session: Session
    @State private var people: [User] = []
    @State private var query = ""

    private var visible: [User] {
        people.filter { query.isEmpty || $0.name.localizedCaseInsensitiveContains(query) || $0.username.localizedCaseInsensitiveContains(query) }
            .sorted { ($0.isOnline == true ? 0 : 1) < ($1.isOnline == true ? 0 : 1) }
    }

    var body: some View {
        List {
            RootHeader(title: "Контакты").headerRow()
            SearchField(text: $query).plainRow()
            if people.isEmpty {
                Text("Здесь будут люди, на которых вы подписаны.").foregroundStyle(Theme.muted).listRowBackground(Color.clear)
            }
            ForEach(visible) { person in
                PersonRow(user: person, subtitle: person.isOnline == true ? "в сети" : nil)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .rowLink(person.username)
                    .listRowBackground(Theme.canvas)
            }
            TabBarClearance().listRowBackground(Color.clear).listRowSeparator(.hidden)
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .scrollDismissesKeyboard(.immediately)
        .background(Theme.canvas)
        .navigationTitle("Контакты")
        .rootScreen()
        .modifier(PostDestinations())
        .navigationDestination(for: String.self) { ProfileView(username: $0) }
        .refreshable { await load() }
        .task { await load() }
    }

    private func load() async {
        guard let me = session.me else { return }
        people = (try? await API.shared.get("/api/users/\(me.username)/following", as: [User].self)) ?? people
    }
}
