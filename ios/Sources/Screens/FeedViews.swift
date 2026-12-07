import SwiftUI

struct Trend: Codable, Hashable { var tag: String; var postsCount: Int? }
struct SearchResults: Codable { var people: [User]?; var tags: [Trend]? }

/// «Главная»: the feed, «Для вас» and «Подписки» as in the Android app.
struct FeedView: View {
    @State private var mode = "for_you"
    @State private var posts: [Post] = []
    @State private var problem: String?

    var body: some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                Picker("Лента", selection: $mode) {
                    Text("Для вас").tag("for_you")
                    Text("Подписки").tag("following")
                }
                .pickerStyle(.segmented)
                .padding(.horizontal, 16).padding(.bottom, 8)
                if let problem { Text(problem).foregroundStyle(Theme.unread).padding() }
                ForEach(posts) { post in
                    NavigationLink(value: post.author) { PostView(post: post) }.buttonStyle(.plain)
                }
                TabBarClearance()
            }
        }
        .background(Theme.canvas)
        .navigationTitle("Главная")
        .navigationDestination(for: User?.self) { user in
            if let user { ProfileView(username: user.username) }
        }
        .refreshable { await load() }
        .task(id: mode) { await load() }
    }

    private func load() async {
        do {
            posts = try await API.shared.get("/api/feed?mode=\(mode)", as: [Post].self)
            problem = nil
        } catch { problem = error.localizedDescription }
    }
}

struct PostView: View {
    let post: Post
    @State private var liked: Bool?
    @State private var likes: Int?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                AvatarView(url: post.author?.avatarUrl, name: post.author?.name ?? "?", size: 38)
                VStack(alignment: .leading, spacing: 1) {
                    NameLine(user: post.author, font: .system(size: 15, weight: .semibold))
                    Text("@\(post.author?.username ?? "") · \(DateText.short(post.createdAt))").font(.system(size: 13)).foregroundStyle(Theme.muted)
                }
            }
            .padding(.horizontal, 16)
            if let text = post.content, !text.isEmpty {
                Text(text).font(.system(size: 16)).padding(.horizontal, 16).frame(maxWidth: .infinity, alignment: .leading)
            }
            if let image = API.shared.media(post.imageUrls?.first ?? post.mediaUrl) {
                ZStack(alignment: .bottomLeading) {
                    AsyncImage(url: image) { phase in
                        if let picture = phase.image { picture.resizable().scaledToFill() } else { Theme.surface }
                    }
                    .frame(height: 300).frame(maxWidth: .infinity).clipped()
                    actions.padding(10)
                }
                .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
                .padding(.horizontal, 12)
            } else {
                actions.padding(.horizontal, 16)
            }
        }
        .padding(.vertical, 12)
        .overlay(alignment: .bottom) { Theme.line.frame(height: 0.5) }
    }

    private var actions: some View {
        let isLiked = liked ?? (post.isLiked == true || post.likedByMe == true)
        return HStack(spacing: 8) {
            Button {
                let next = !isLiked
                liked = next
                likes = (likes ?? post.likesCount ?? 0) + (next ? 1 : -1)
                // The website's like is a toggle on the same endpoint (lib/api.ts likePost).
                Task { _ = try? await API.shared.post("/api/feed/\(post.id)/like", as: Ignored.self) }
            } label: {
                Label("\(likes ?? post.likesCount ?? 0)", systemImage: isLiked ? "heart.fill" : "heart")
                    .foregroundStyle(isLiked ? Theme.unread : .white)
            }
            Label("\(post.commentsCount ?? 0)", systemImage: "bubble.left")
        }
        .font(.system(size: 14, weight: .semibold))
        .labelStyle(.titleAndIcon)
        .buttonStyle(.plain)
        .padding(.horizontal, 14).frame(height: 38)
        .glassCapsule(interactive: true)
    }
}

/// «Обзор»: trends and people search.
struct ExploreView: View {
    @State private var query = ""
    @State private var trends: [Trend] = []
    @State private var people: [User] = []

    var body: some View {
        List {
            if query.isEmpty {
                ForEach(trends, id: \.tag) { trend in
                    HStack {
                        Text("#\(trend.tag)").font(.system(size: 16, weight: .semibold))
                        Spacer()
                        Text("\(trend.postsCount ?? 0) публ.").foregroundStyle(Theme.muted)
                    }
                    .listRowBackground(Theme.canvas)
                }
            } else {
                ForEach(people) { person in
                    NavigationLink(value: person) { PersonRow(user: person) }.listRowBackground(Theme.canvas)
                }
            }
            TabBarClearance().listRowBackground(Color.clear).listRowSeparator(.hidden)
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(Theme.canvas)
        .navigationTitle("Обзор")
        .searchable(text: $query, prompt: "Люди, сообщества, теги")
        .navigationDestination(for: User.self) { ProfileView(username: $0.username) }
        .task { trends = (try? await API.shared.get("/api/trends?limit=20", as: [Trend].self)) ?? [] }
        .task(id: query) {
            guard query.count >= 2 else { people = []; return }
            try? await Task.sleep(nanoseconds: 300_000_000)
            let encoded = query.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? query
            people = (try? await API.shared.get("/api/search?q=\(encoded)", as: SearchResults.self))?.people ?? []
        }
    }
}

struct PersonRow: View {
    let user: User
    var subtitle: String?
    var body: some View {
        HStack(spacing: 12) {
            AvatarView(url: user.avatarUrl, name: user.name, size: 46, online: user.isOnline == true)
            VStack(alignment: .leading, spacing: 2) {
                NameLine(user: user)
                Text(subtitle ?? "@\(user.username)").font(.system(size: 14))
                    .foregroundStyle(user.isOnline == true && subtitle == nil ? Theme.accent : Theme.muted)
            }
        }
        .padding(.vertical, 2)
    }
}

/// «Уведы»: notifications.
struct NotificationsView: View {
    @State private var items: [NotificationItem] = []
    @State private var problem: String?

    var body: some View {
        List {
            if let problem { Text(problem).foregroundStyle(Theme.unread).listRowBackground(Color.clear) }
            ForEach(items) { item in
                HStack(alignment: .top, spacing: 12) {
                    AvatarView(url: item.actor?.avatarUrl, name: item.actor?.name ?? "GRAM", size: 44)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(item.text ?? item.message ?? "").font(.system(size: 15))
                        Text(DateText.short(item.createdAt)).font(.system(size: 13)).foregroundStyle(Theme.muted)
                    }
                }
                .listRowBackground(item.isRead == false ? Theme.accent.opacity(0.08) : Theme.canvas)
            }
            TabBarClearance().listRowBackground(Color.clear).listRowSeparator(.hidden)
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(Theme.canvas)
        .navigationTitle("Уведомления")
        .refreshable { await load() }
        .task { await load() }
    }

    private func load() async {
        do { items = try await API.shared.get("/api/notifications", as: [NotificationItem].self); problem = nil }
        catch { problem = error.localizedDescription }
    }
}

/// «Контакты»: the people you follow, as on the website and in the app.
struct ContactsView: View {
    @EnvironmentObject private var session: Session
    @State private var people: [User] = []
    @State private var query = ""

    var body: some View {
        List {
            ForEach(people.filter { query.isEmpty || $0.name.localizedCaseInsensitiveContains(query) }) { person in
                NavigationLink(value: person) {
                    PersonRow(user: person, subtitle: person.isOnline == true ? "в сети" : nil)
                }
                .listRowBackground(Theme.canvas)
            }
            TabBarClearance().listRowBackground(Color.clear).listRowSeparator(.hidden)
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(Theme.canvas)
        .navigationTitle("Контакты")
        .searchable(text: $query, prompt: "Поиск")
        .navigationDestination(for: User.self) { ProfileView(username: $0.username) }
        .refreshable { await load() }
        .task { await load() }
    }

    private func load() async {
        guard let me = session.me else { return }
        people = (try? await API.shared.get("/api/users/\(me.username)/following", as: [User].self)) ?? []
    }
}
