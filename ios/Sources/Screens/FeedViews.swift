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
                        PostView(post: post) { removed in posts.removeAll { $0.id == removed.id } }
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
                    PostView(post: post) { removed in posts.removeAll { $0.id == removed.id } }
                }
            }
        }
        .background(Theme.canvas)
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await load() }
        .task { await load() }
    }

    private func load() async {
        posts = (try? await API.shared.get(source, as: [Post].self)) ?? posts
        loaded = true
    }
}

/// One post card: author, text with tappable hashtags, pictures, and the action row
/// (like, comments, repost, bookmark, share) the website and Android show.
struct PostView: View {
    let post: Post
    var linked = true
    var removed: (Post) -> Void = { _ in }
    @EnvironmentObject private var session: Session
    @State private var liked: Bool?
    @State private var likes: Int?
    @State private var reposted: Bool?
    @State private var reposts: Int?
    @State private var bookmarked: Bool?
    @State private var confirmDelete = false

    init(post: Post, linked: Bool = true, removed: @escaping (Post) -> Void = { _ in }) {
        self.post = post
        self.linked = linked
        self.removed = removed
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                NavigationLink(value: post.author?.username ?? "") {
                    HStack(spacing: 10) {
                        AvatarView(url: post.author?.avatarUrl, name: post.author?.name ?? "?", size: 38)
                        VStack(alignment: .leading, spacing: 1) {
                            NameLine(user: post.author, size: 15, weight: .semibold)
                            Text("@\(post.author?.username ?? "") · \(DateText.short(post.createdAt))").font(.gram(13)).foregroundStyle(Theme.muted)
                        }
                    }
                }
                .buttonStyle(.plain)
                .disabled(post.author == nil)
                Spacer()
                Menu {
                    ShareLink(item: API.shared.url("/post/\(post.id)")) { Label("Поделиться", systemImage: "square.and.arrow.up") }
                    if let text = post.content, !text.isEmpty {
                        Button { UIPasteboard.general.string = text } label: { Label("Копировать текст", systemImage: "doc.on.doc") }
                    }
                    if post.author?.id == session.me?.id {
                        Button(role: .destructive) { confirmDelete = true } label: { Label("Удалить", systemImage: "trash") }
                    }
                } label: {
                    Image(systemName: "ellipsis").font(.gram(17, .semibold)).foregroundStyle(Theme.muted)
                        .frame(width: 36, height: 36).contentShape(Rectangle())
                }
                .accessibilityLabel("Ещё")
            }
            .padding(.horizontal, 16)
            main(for: post)
        }
        .padding(.vertical, 12)
        .overlay(alignment: .bottom) { Theme.line.frame(height: 0.5) }
        .confirmationDialog("Удалить публикацию?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Удалить", role: .destructive) {
                Task {
                    if (try? await API.shared.delete("/api/feed/\(post.id)")) != nil { removed(post) }
                }
            }
        }
    }

    @ViewBuilder
    private func main(for post: Post) -> some View {
        let content = VStack(alignment: .leading, spacing: 10) {
            if let text = post.content, !text.isEmpty {
                RichText(text: text).padding(.horizontal, 16).frame(maxWidth: .infinity, alignment: .leading)
            }
            if let image = API.shared.media(post.picture) {
                AsyncImage(url: image) { phase in
                    if let picture = phase.image { picture.resizable().scaledToFill() } else { Theme.surface }
                }
                .frame(height: 300).frame(maxWidth: .infinity).clipped()
                .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
                .overlay(alignment: .topTrailing) {
                    if (post.imageUrls?.count ?? 0) > 1 {
                        Text("1/\(post.imageUrls?.count ?? 1)").font(.gram(12, .semibold))
                            .padding(.horizontal, 8).padding(.vertical, 3).glassCapsule().padding(10)
                    }
                }
                .padding(.horizontal, 12)
            }
        }
        if linked {
            NavigationLink(value: post) { content }.buttonStyle(.plain)
        } else {
            content
        }
        actions.padding(.horizontal, 12)
    }

    private var actions: some View {
        let isLiked = liked ?? (post.isLiked == true || post.likedByMe == true)
        let isReposted = reposted ?? (post.isReposted == true)
        let isSaved = bookmarked ?? (post.isBookmarked == true)
        return HStack(spacing: 6) {
            Button {
                let next = !isLiked
                liked = next
                likes = (likes ?? post.likesCount ?? 0) + (next ? 1 : -1)
                // The website's like is a toggle on the same endpoint (lib/api.ts likePost).
                Task { _ = try? await API.shared.post("/api/feed/\(post.id)/like", as: Ignored.self) }
            } label: {
                chip("\(likes ?? post.likesCount ?? 0)", isLiked ? "heart.fill" : "heart", tint: isLiked ? Theme.unread : .white)
            }
            if linked {
                NavigationLink(value: post) { chip("\(post.commentsCount ?? 0)", "bubble.left", tint: .white) }
            } else {
                chip("\(post.commentsCount ?? 0)", "bubble.left", tint: .white)
            }
            Button {
                Task {
                    if let state = try? await API.shared.post("/api/feed/\(post.id)/repost", as: ToggleState.self) {
                        reposted = state.active
                        reposts = state.count
                    }
                }
            } label: {
                chip("\(reposts ?? post.repostsCount ?? 0)", "arrow.2.squarepath", tint: isReposted ? Theme.online : .white)
            }
            Spacer()
            if let views = post.viewsCount, views > 0 {
                Label("\(views)", systemImage: "eye").font(.gram(13)).foregroundStyle(Theme.muted)
            }
            Button {
                Task {
                    if let state = try? await API.shared.post("/api/feed/\(post.id)/bookmark", as: ToggleState.self) { bookmarked = state.active }
                }
            } label: {
                Image(systemName: isSaved ? "bookmark.fill" : "bookmark")
                    .font(.gram(15, .semibold))
                    .foregroundStyle(isSaved ? Theme.accent : .white)
                    .frame(width: 38, height: 38)
                    .glassCircle()
            }
            .accessibilityLabel(isSaved ? "Убрать из сохранённого" : "Сохранить")
        }
        .buttonStyle(.plain)
    }

    private func chip(_ text: String, _ icon: String, tint: Color) -> some View {
        Label(text, systemImage: icon)
            .font(.gram(14, .semibold))
            .foregroundStyle(tint)
            .labelStyle(.titleAndIcon)
            .padding(.horizontal, 12).frame(height: 36)
            .glassCapsule(interactive: true)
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
    let post: Post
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
        do { comments = try await API.shared.get("/api/feed/\(post.id)/comments", as: [Comment].self) }
        catch { if !(error is CancellationError) { problem = error.localizedDescription } }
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
                    PhotosPicker(selection: $items, maxSelectionCount: 4, matching: .images) {
                        Label(previews.isEmpty ? "Добавить фото" : "Изменить фото", systemImage: "photo.on.rectangle")
                            .font(.gram(15, .semibold))
                            .padding(.horizontal, 16).frame(height: 40)
                            .glassCapsule(interactive: true)
                    }
                    .buttonStyle(.plain)
                    if let problem { Text(problem).foregroundStyle(Theme.unread) }
                }
                .padding(16)
            }
            .background(Theme.canvas)
            .navigationTitle(wallUsername == nil ? "Новая публикация" : "Запись на стене")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { Button("Отмена") { dismiss() } }
                ToolbarItem(placement: .topBarTrailing) {
                    Button { Task { await publish() } } label: {
                        if sending { ProgressView() } else { Text("Опубликовать").bold() }
                    }
                    .disabled(sending || (text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && previews.isEmpty))
                }
            }
            .onChange(of: items) { _, picked in
                Task {
                    var images: [UIImage] = []
                    for item in picked {
                        if let data = try? await item.loadTransferable(type: Data.self), let image = UIImage(data: data) { images.append(image) }
                    }
                    previews = images
                }
            }
        }
        .preferredColorScheme(.dark)
    }

    private func publish() async {
        sending = true
        defer { sending = false }
        do {
            var urls: [String] = []
            for image in previews {
                guard let data = image.jpegData(compressionQuality: 0.86) else { continue }
                let uploaded = try await API.shared.upload("/api/feed/media", file: data, name: "photo.jpg", mime: "image/jpeg", as: Uploaded.self)
                urls.append(uploaded.url)
            }
            let post = try await API.shared.post("/api/feed", PostInput(content: text.trimmingCharacters(in: .whitespacesAndNewlines), imageUrls: urls.isEmpty ? nil : urls, wallUsername: wallUsername), as: Post.self)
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

/// «Уведы»: notifications; opening the page marks them read, as on the website.
struct NotificationsView: View {
    @EnvironmentObject private var session: Session
    @State private var items: [NotificationItem] = []
    @State private var problem: String?

    var body: some View {
        List {
            RootHeader(title: "Уведомления") {
                GlassIconButton(systemName: "checkmark.circle", label: "Прочитать все") { Task { await readAll() } }
            }
            .headerRow()
            if let problem { Text(problem).foregroundStyle(Theme.unread).listRowBackground(Color.clear) }
            if items.isEmpty && problem == nil {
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
                        Text(item.text ?? item.message ?? "").font(.gram(15))
                        Text(DateText.short(item.createdAt)).font(.gram(13)).foregroundStyle(Theme.muted)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .rowLink(optional: item.actor?.username)
                .listRowBackground(item.isRead == false ? Theme.accent.opacity(0.08) : Theme.canvas)
                .contextMenu {
                    Button(role: .destructive) { Task { await remove(item) } } label: { Label("Удалить", systemImage: "trash") }
                }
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
        .refreshable { await load() }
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

    private func load() async {
        do {
            items = try await API.shared.get("/api/notifications", as: [NotificationItem].self)
            session.unreadAlerts = items.filter { $0.isRead == false }.count
            problem = nil
        } catch {
            if !(error is CancellationError) { problem = error.localizedDescription }
        }
    }

    private func readAll() async {
        _ = try? await API.shared.post("/api/notifications/read-all", as: Ignored.self)
        await load()
    }

    private func remove(_ item: NotificationItem) async {
        if (try? await API.shared.delete("/api/notifications/\(item.id)")) != nil {
            items.removeAll { $0.id == item.id }
        }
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
