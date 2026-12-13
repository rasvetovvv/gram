import SwiftUI
import AVKit

/// A row never assumes ownership from the current page (including profiles and reposts).
struct PostView: View {
    let post: Post
    var linked = true
    var inFeed = false
    @EnvironmentObject private var session: Session
    @State private var confirmDelete = false
    @State private var panel: PostPanel?
    @State private var busy = false
    @State private var failure: String?
    @State private var receipt: String?
    @State private var revealed = false
    @State private var pictureIndex = 0
    @State private var ratio: CGFloat = 1.65
    @State private var photoAlbum: PhotoAlbum?
    @Environment(\.gramMotion) private var motion
    @Namespace private var postZoom

    private var path: String { "/api/feed/\(post.id)" }
    private var link: URL { API.shared.url("/post/\(post.id)") }
    private var mine: Bool { post.owned(by: session.me?.id) }
    private var liked: Bool { post.isLiked ?? post.likedByMe ?? false }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let by = post.repostedBy {
                Label("Репост · \(by.name)", systemImage: "arrow.2.squarepath")
                    .font(.gram(13, .medium)).foregroundStyle(Theme.muted).padding(.horizontal, 16)
            }
            HStack(spacing: 8) {
                header
                Spacer(minLength: 0)
                if post.isPinned == true {
                    Image(systemName: "pin.fill").font(.gram(13)).foregroundStyle(Theme.accent)
                        .accessibilityLabel("Закреплено")
                }
                Menu { menuItems } label: {
                    Image(systemName: "ellipsis").font(.gram(17, .semibold)).foregroundStyle(Theme.muted)
                        .frame(width: 40, height: 40).contentShape(Rectangle())
                }
                .accessibilityLabel("Действия с публикацией")
                .disabled(busy)
            }.padding(.leading, 16).padding(.trailing, 8)
            if let text = post.content, !text.isEmpty {
                let rich = GramText(text)
                let content = Text(rich.attributed()).font(.gram(16)).lineSpacing(3).tint(Theme.accent)
                    .padding(.horizontal, 16).frame(maxWidth: .infinity, alignment: .leading)
                if linked && !rich.parts.contains(where: { $0.url != nil }) {
                    NavigationLink(value: post) { content }.buttonStyle(.plain)
                } else { content.textSelection(.enabled) }
                if post.linkUrl == nil, post.pictures.isEmpty, post.sensitive != true, let link = rich.card {
                    GramLinkCard(link: link).padding(.horizontal, 16)
                }
            }
            attachments
            if let poll = post.poll {
                PostPollView(poll: poll) { index in run(.vote(index)) }
                    .padding(.horizontal, 16).disabled(busy)
            }
            actions.padding(.horizontal, 12).disabled(busy)
            if let receipt {
                Text(receipt).font(.gram(13, .medium)).foregroundStyle(Theme.online)
                    .padding(.horizontal, 16)
                    .task(id: receipt) {
                        try? await Task.sleep(for: .seconds(3))
                        if !Task.isCancelled { self.receipt = nil }
                    }
            }
        }
        .padding(.vertical, 12)
        .overlay(alignment: .bottom) { Theme.line.frame(height: 0.5) }
        .confirmationDialog("Удалить публикацию?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Удалить", role: .destructive) { run(.delete) }
        }
        .alert("Не удалось выполнить действие", isPresented: Binding(get: { failure != nil }, set: { if !$0 { failure = nil } })) {
            Button("Закрыть", role: .cancel) {}
        } message: { Text(failure ?? "") }
        .task {
            if Demo.enabled && inFeed && post.id == "p1" {
                if Demo.screen == "forward" { panel = .send }
                if Demo.screen == "viewers" { panel = .viewers }
            }
        }
        .fullScreenCover(item: $photoAlbum) { album in
            PhotoViewer(album: album)
                .gramPhotoDestination(album.items[album.start].id, in: postZoom, reduced: motion.reduced)
        }
        .sheet(item: $panel) { action in
            Group {
                switch action {
                case .edit, .report:
                    PostForm(post: post, reporting: action == .report) { receipt = $0 }
                case .viewers: PostReaders(id: post.id)
                case .send: PostForward(id: post.id) { receipt = $0 }
                }
            }
            .preferredColorScheme(.dark).presentationDragIndicator(.visible)
        }
    }

    @ViewBuilder private var header: some View {
        if let channel = post.communityTitle {
            HStack(spacing: 10) {
                AvatarView(url: post.communityAvatarUrl, name: channel, size: 42)
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 4) {
                        Text(channel).font(.gram(15, .semibold))
                        if post.communityVerified == true { VerifiedMark(size: 15) }
                    }
                    subtitle(post.communitySlug)
                }
            }
            .contentShape(Rectangle())
            .rowLink(optional: post.communitySlug.flatMap { GramLink(API.shared.url("/c/" + $0)) })
        } else if let author = post.author {
            NavigationLink(value: author.username) {
                HStack(spacing: 10) {
                    AvatarView(url: author.avatarUrl, name: author.name, size: 42)
                    VStack(alignment: .leading, spacing: 2) {
                        NameLine(user: author, size: 15, weight: .semibold)
                        subtitle(author.username)
                    }
                }
            }.buttonStyle(.plain)
        }
    }

    private func subtitle(_ username: String?) -> some View {
        Text([username.map { "@\($0)" }, DateText.short(post.createdAt), post.editedAt == nil ? nil : "изменено"]
            .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · "))
            .font(.gram(13)).lineLimit(1).foregroundStyle(Theme.muted)
    }

    @ViewBuilder private var menuItems: some View {
        Section {
            Button { panel = .send } label: { Label("Отправить в чат", systemImage: "paperplane") }
            ShareLink(item: link) { Label("Поделиться", systemImage: "square.and.arrow.up") }
            Button { UIPasteboard.general.url = link; receipt = "Ссылка скопирована" } label: {
                Label("Скопировать ссылку", systemImage: "link")
            }
            if let text = post.content, !text.isEmpty {
                Button { UIPasteboard.general.string = text; receipt = "Текст скопирован" } label: {
                    Label("Копировать текст", systemImage: "doc.on.doc")
                }
            }
            Button { run(.bookmark) } label: {
                Label(post.isBookmarked == true ? "Убрать из сохранённого" : "Сохранить", systemImage: post.isBookmarked == true ? "bookmark.slash" : "bookmark")
            }
            Button { run(.mute) } label: {
                Label(post.isMuted == true ? "Включить уведомления" : "Отключить уведомления", systemImage: post.isMuted == true ? "bell" : "bell.slash")
            }
        }
        if mine {
            Section {
                Button { panel = .edit } label: { Label("Изменить", systemImage: "pencil") }
                Button { run(.pin) } label: {
                    Label(post.isPinned == true ? "Открепить" : "Закрепить", systemImage: post.isPinned == true ? "pin.slash" : "pin")
                }
                Button { panel = .viewers } label: { Label("Кто смотрел", systemImage: "eye") }
            }
        } else if post.canFlag(by: session.me?.id) {
            Section {
                if inFeed {
                    Button { run(.hide("post")) } label: { Label("Скрыть публикацию", systemImage: "eye.slash") }
                    if let author = post.author, post.communitySlug == nil {
                        Button { run(.hide("author")) } label: {
                            Label("Не показывать от @\(author.username)", systemImage: "person.crop.circle.badge.minus")
                        }
                    }
                }
                Button(role: .destructive) { panel = .report } label: { Label("Пожаловаться", systemImage: "flag") }
            }
        }
        if post.canDelete ?? mine {
            Button(role: .destructive) { confirmDelete = true } label: { Label("Удалить", systemImage: "trash") }
        }
    }

    private func showPicture(_ index: Int) {
        let items = post.pictures.enumerated().compactMap { pair -> GalleryPhoto? in
            guard let url = API.shared.media(pair.element) else { return nil }
            return GalleryPhoto(id: String(pair.offset), url: url, title: post.communityTitle ?? post.author?.name ?? "Публикация",
                                date: post.createdAt, caption: post.content)
        }
        photoAlbum = PhotoAlbum(items, selected: String(index))
    }

    @ViewBuilder private var attachments: some View {
        if post.sensitive == true && !revealed && (post.picture != nil || post.videoUrl != nil) {
            Button { revealed = true } label: {
                VStack(spacing: 10) {
                    Image(systemName: "eye.slash").font(.title2)
                    Text("Материал 18+").font(.gram(17, .bold))
                    Text("Показать").foregroundStyle(Theme.accent)
                }.frame(maxWidth: .infinity, minHeight: 164)
                    .background(Theme.surface, in: RoundedRectangle(cornerRadius: 20))
            }.buttonStyle(.plain).padding(.horizontal, 12)
        } else if !post.pictures.isEmpty {
            Color.clear.aspectRatio(ratio, contentMode: .fit)
                .overlay {
                    TabView(selection: $pictureIndex) {
                        ForEach(Array(post.pictures.enumerated()), id: \.offset) { index, item in
                            PostPicture(path: item)
                                .contentShape(Rectangle())
                                .gramPhotoSource(String(index), in: postZoom)
                                .onTapGesture { showPicture(index) }
                                .accessibilityAddTraits(.isButton)
                                .accessibilityLabel("Открыть фото \(index + 1)")
                                .tag(index)
                        }
                    }.tabViewStyle(.page(indexDisplayMode: .never))
                }
                .background(Theme.surface)
                .task(id: post.pictures) {
                    if !post.pictures.indices.contains(pictureIndex) { pictureIndex = 0 }
                    guard let path = post.pictures.first, let url = API.shared.media(path),
                          let picture = try? await PhotoStore.shared.image(url, maxPixel: 1440),
                          picture.size.height > 0, !Task.isCancelled else { return }
                    let aspect = picture.size.width / picture.size.height
                    withAnimation(motion.layout) { ratio = min(3.2, max(0.74, aspect)) }
                }
            .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
            .overlay(alignment: .topTrailing) {
                if post.pictures.count > 1 {
                    Text("\(pictureIndex + 1)/\(post.pictures.count)").font(.gram(12, .semibold))
                        .padding(.horizontal, 8).padding(.vertical, 4).glassCapsule().padding(10)
                }
            }.padding(.horizontal, 12)
        } else if let video = API.shared.media(post.videoUrl) {
            PostVideo(url: video).padding(.horizontal, 12)
        }
        if let file = API.shared.media(post.fileUrl), ["http", "https"].contains(file.scheme?.lowercased() ?? "") {
            Link(destination: file) { Label(post.fileName ?? "Документ", systemImage: "doc") }.padding(.horizontal, 16)
        }
        if let value = post.linkUrl, let url = URL(string: value), let card = GramLink(url), post.sensitive != true || revealed {
            GramLinkCard(link: card, title: post.linkTitle).padding(.horizontal, 16)
        }
    }

    private var actions: some View {
        HStack(spacing: 6) {
            Button { run(.like) } label: {
                chip(post.likesCount ?? 0, liked ? "heart.fill" : "heart", tint: liked ? Theme.unread : .white)
            }.accessibilityLabel("Нравится: \(post.likesCount ?? 0)")
            if linked {
                NavigationLink(value: post) { chip(post.commentsCount ?? 0, "bubble.left") }
                    .accessibilityLabel("Комментарии: \(post.commentsCount ?? 0)")
            } else { chip(post.commentsCount ?? 0, "bubble.left") }
            Button { run(.repost) } label: {
                chip(post.repostsCount ?? 0, "arrow.2.squarepath", tint: post.isReposted == true ? Theme.online : .white)
            }.accessibilityLabel("Репосты: \(post.repostsCount ?? 0)")
            Button { panel = .send } label: {
                Image(systemName: "paperplane").font(.gram(16, .medium)).frame(width: 34, height: 40)
            }.accessibilityLabel("Отправить в чат")
            Spacer(minLength: 0)
            if let views = post.viewsCount, views > 0 {
                let count = Label(views.formatted(.number.notation(.compactName)), systemImage: "eye")
                    .font(.gram(13)).foregroundStyle(Theme.muted)
                if mine { Button { panel = .viewers } label: { count }.accessibilityLabel("Кто смотрел. Просмотры: \(views)") }
                else { count }
            }
            Button { run(.bookmark) } label: {
                Image(systemName: post.isBookmarked == true ? "bookmark.fill" : "bookmark")
                    .font(.gram(15, .semibold)).foregroundStyle(post.isBookmarked == true ? Theme.accent : .white)
                    .frame(width: 34, height: 40).contentShape(Rectangle())
                    .contentTransition(motion.reduced ? .opacity : .symbolEffect(.replace))
                    .animation(motion.feedback, value: post.isBookmarked)
            }.accessibilityLabel(post.isBookmarked == true ? "Убрать из сохранённого" : "Сохранить")
        }
        .lineLimit(1).minimumScaleFactor(0.74).buttonStyle(GramPress())
    }

    private func chip(_ value: Int, _ icon: String, tint: Color = .white) -> some View {
        HStack(spacing: 5) {
            Image(systemName: icon)
                .contentTransition(motion.reduced ? .opacity : .symbolEffect(.replace))
            Text(value.formatted(.number.notation(.compactName)))
                .monospacedDigit()
                .contentTransition(motion.reduced ? .opacity : .numericText(value: Double(value)))
        }
        .font(.gram(14, .semibold)).foregroundStyle(tint)
        .padding(.horizontal, 5).frame(minWidth: 40, minHeight: 40).contentShape(Rectangle())
        .animation(motion.feedback, value: value)
        .animation(motion.feedback, value: icon)
    }

    enum Action { case delete, like, pin, mute, repost, bookmark, vote(Int), hide(String) }

    private func run(_ action: Action) {
        guard !busy else { return }
        busy = true
        Task {
            defer { busy = false }
            var next = post
            let api = API.shared
            do {
                switch action {
                case .delete:
                    try await api.delete(path)
                    PostChange.deleted(post.id).publish()
                    return
                case .like:
                    next = try await api.post(path + "/like")
                case .vote(let index):
                    next = try await api.post(path + "/poll/\(index)")
                case .repost:
                    let result = try await api.post(path + "/repost", as: ToggleState.self)
                    next.isReposted = result.active
                    next.repostsCount = result.count
                case .bookmark:
                    let result = try await api.post(path + "/bookmark", as: ToggleState.self)
                    next.isBookmarked = result.active
                    receipt = result.active ? "Добавлено в сохранённое" : "Удалено из сохранённого"
                case .mute:
                    if post.isMuted == true { try await api.delete(path + "/mute") }
                    else { _ = try await api.post(path + "/mute", as: Ignored.self) }
                    next.isMuted = post.isMuted != true
                    receipt = next.isMuted == true ? "Уведомления отключены" : "Уведомления включены"
                case .pin:
                    if post.isPinned == true {
                        try await api.delete(path + "/pin")
                        next.isPinned = false
                    } else { next = try await api.post(path + "/pin") }
                    receipt = next.isPinned == true ? "Публикация закреплена" : "Публикация откреплена"
                case .hide(let scope):
                    guard let target = scope == "post" ? post.id : post.author?.id else { return }
                    _ = try await api.post(path + "/not-interested?scope=\(scope)", as: Ignored.self)
                    PostChange.hidden(FeedFilter(scope: scope, id: target)).publish()
                    return
                }
                PostChange.updated(next).publish()
            } catch { failure = error.localizedDescription }
        }
    }
}

private struct PostVideo: View {
    let url: URL
    @State private var player: AVPlayer?

    var body: some View {
        VideoPlayer(player: player)
            .frame(height: 260).clipShape(RoundedRectangle(cornerRadius: 20))
            .onAppear { player = AVPlayer(url: url) }
            .onDisappear { player?.pause(); player = nil }
    }
}

private struct PostPollView: View {
    let poll: PostPoll
    let vote: (Int) -> Void

    var body: some View {
        TimelineView(.periodic(from: .now, by: 30)) { timeline in
            let closed = poll.closed(at: timeline.date)
            let results = poll.myChoice != nil || closed
            VStack(alignment: .leading, spacing: 7) {
                ForEach(poll.options, id: \.index) { item in
                    let fraction = Double(item.votes) / Double(max(poll.totalVotes, 1))
                    let chosen = poll.myChoice == item.index
                    Button { if !results { vote(item.index) } } label: {
                        HStack(spacing: 10) {
                            if chosen { Image(systemName: "checkmark.circle.fill").foregroundStyle(Theme.accent) }
                            Text(item.text).multilineTextAlignment(.leading)
                            Spacer(minLength: 0)
                            if results { Text(fraction.formatted(.percent.precision(.fractionLength(0)))).monospacedDigit() }
                        }
                        .font(.gram(15, .medium)).padding(.horizontal, 12).padding(.vertical, 10).frame(minHeight: 44)
                        .background {
                            GeometryReader { proxy in
                                Theme.surface.overlay(alignment: .leading) {
                                    if results {
                                        Rectangle().fill(Theme.accent.opacity(chosen ? 0.42 : 0.20))
                                            .frame(width: proxy.size.width * fraction)
                                    }
                                }
                            }
                        }
                        .clipShape(RoundedRectangle(cornerRadius: 14))
                    }
                    .buttonStyle(.plain).allowsHitTesting(!results).accessibilityRespondsToUserInteraction(!results)
                }
                HStack {
                    Text("Голосов: \(poll.totalVotes)")
                    Spacer()
                    if closed { Text("Завершён") }
                    else if let date = DateText.date(poll.expiresAt) {
                        Text("До \(date.formatted(date: .abbreviated, time: .shortened))")
                    }
                }
                .font(.gram(13)).foregroundStyle(Theme.muted)
            }
        }
    }
}

private struct PostPicture: View {
    let path: String
    @State private var picture: UIImage?
    @State private var failed = false
    var body: some View {
        Group {
            if let picture { Image(uiImage: picture).resizable().scaledToFit() }
            else if failed { Image(systemName: "photo").foregroundStyle(Theme.muted) }
            else { ProgressView() }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .task(id: path) {
            picture = nil
            failed = false
            guard let url = API.shared.media(path) else { failed = true; return }
            do {
                let image = try await PhotoStore.shared.image(url, maxPixel: 1440)
                if !Task.isCancelled { picture = image }
            } catch { if !Task.isCancelled { failed = true } }
        }
    }
}
