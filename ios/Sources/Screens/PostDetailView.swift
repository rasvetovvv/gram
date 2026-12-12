import SwiftUI
import UIKit

struct PostDetailView: View {
    @State private var post: Post
    @State private var thread: Discussion
    @Environment(\.dismiss) private var dismiss
    @State private var busy = false
    @State private var failure: String?
    @State private var deleting: Comment?
    @State private var replyTo: Comment?
    @State private var editing: Comment?
    @State private var draft = ""
    @State private var revision = ""
    @FocusState private var typing: Bool
    @Environment(\.gramMotion) private var motion

    init(post: Post) {
        _post = State(initialValue: post)
        _thread = State(initialValue: Discussion(postID: post.id))
    }

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    PostView(post: post, linked: false)
                    heading
                    if !thread.branch().started {
                        if busy { ProgressView().frame(maxWidth: .infinity).padding() }
                        else {
                            Button("Загрузить комментарии") { Task { await reload() } }.padding()
                        }
                    } else if thread.branch().ids.isEmpty {
                        Text("Будьте первым, кто ответит.").foregroundStyle(Theme.muted).padding(16)
                    }
                    ForEach(thread.rows) { row in
                        if row.more {
                            Button { Task { await more(row.key) } } label: {
                                Label(row.key.isEmpty ? "Ещё комментарии" : "Ещё ответы", systemImage: "chevron.down")
                                    .font(.gram(14, .semibold)).padding(.leading, row.depth == 0 ? 16 : 54)
                                    .frame(height: 44)
                            }.disabled(busy)
                        } else if let item = thread.byID[row.key] {
                            commentRow(item, depth: row.depth).transition(motion.inset)
                        }
                    }
                    Color.clear.frame(height: 10)
                }
            }
            .scrollDismissesKeyboard(.interactively)
            .safeAreaInset(edge: .bottom) {
                composer {
                    Task {
                        if let id = await send() {
                            await Task.yield()
                            withAnimation(motion.travel) { proxy.scrollTo(id, anchor: .center) }
                        }
                    }
                }
            }
        }
        .background(Theme.canvas)
        .navigationTitle("Публикация")
        .navigationBarTitleDisplayMode(.inline)
        .alert("Удалить комментарий?", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }),
               presenting: deleting) { item in
            Button("Удалить", role: .destructive) { Task { await remove(item) } }
            Button("Отмена", role: .cancel) {}
        } message: { _ in
            Text("Ответы на этот комментарий тоже будут удалены.")
        }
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
        .refreshable { await reload() }
        .task { if !thread.branch().started { await reload() } }
    }

    private var heading: some View {
        HStack {
            Text("Комментарии").font(.gram(16, .semibold))
            if let count = post.commentsCount, count > 0 {
                Text(String(count)).font(.gram(14, .medium)).foregroundStyle(Theme.muted)
            }
            Spacer(minLength: 4)
            Menu {
                ForEach(CommentOrder.allCases, id: \.self) { order in
                    Button { Task { await reload(order) } } label: {
                        if order == thread.order { Label(order.title, systemImage: "checkmark") }
                        else { Text(order.title) }
                    }
                }
            } label: {
                HStack(spacing: 5) {
                    Text(thread.order.title)
                    Image(systemName: "chevron.down").font(.gram(11, .bold))
                }.font(.gram(13, .medium)).frame(minHeight: 44)
            }.disabled(busy || editing != nil || replyTo != nil)
        }.padding(.horizontal, 16).padding(.top, 6)
    }

    private func commentRow(_ item: Comment, depth: Int) -> some View {
        let group = thread.branch(item.id)
        let count = max(item.repliesCount ?? 0, group.ids.count)
        return HStack(alignment: .top, spacing: 10) {
            NavigationLink(value: item.author?.username) {
                AvatarView(url: item.author?.avatarUrl, name: item.author?.name ?? "?", size: depth > 0 ? 29 : 36)
            }.buttonStyle(.plain)
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 6) {
                    NavigationLink(value: item.author?.username) {
                        NameLine(user: item.author, size: 14, weight: .semibold).lineLimit(1)
                    }.buttonStyle(.plain)
                    if let author = item.author, author.id == (item.postAuthorId ?? post.author?.id) {
                        Text("Автор").font(.gram(11, .semibold)).foregroundStyle(Theme.accent)
                    }
                    Spacer(minLength: 0)
                    Menu { options(item) } label: {
                        Image(systemName: "ellipsis").foregroundStyle(Theme.muted)
                            .frame(width: 36, height: 28).contentShape(Rectangle())
                    }.accessibilityLabel("Действия с комментарием").disabled(busy)
                }
                if depth > 1, let parent = item.replyToDisplayName {
                    Label(parent, systemImage: "arrowshape.turn.up.left").font(.gram(12)).foregroundStyle(Theme.muted).lineLimit(1)
                }
                RichText(text: item.content, size: 15).fixedSize(horizontal: false, vertical: true)
                HStack(spacing: 12) {
                    Text(DateText.short(item.createdAt) + (item.editedAt == nil ? "" : " · изм."))
                        .font(.gram(12)).foregroundStyle(Theme.muted).lineLimit(1)
                    Button("Ответить") { reply(item) }.font(.gram(13, .semibold)).foregroundStyle(Theme.muted)
                    Spacer(minLength: 0)
                    Button { Task { await like(item) } } label: {
                        HStack(spacing: 4) {
                            Image(systemName: item.likedByMe == true ? "heart.fill" : "heart")
                            if let likes = item.likesCount, likes > 0 { Text(String(likes)) }
                        }.font(.gram(14, .medium)).frame(minWidth: 36, minHeight: 34)
                            .foregroundStyle(item.likedByMe == true ? Theme.unread : Theme.muted)
                    }
                    .accessibilityLabel(item.likedByMe == true ? "Убрать отметку" : "Нравится")
                    .accessibilityValue(String(item.likesCount ?? 0))
                }.buttonStyle(.plain).disabled(busy)
                if count > 0 || !group.ids.isEmpty {
                    Button {
                        if !group.started && group.ids.isEmpty { Task { await more(item.id) } }
                        else { withAnimation(motion.layout) { thread.toggle(item.id) } }
                    } label: {
                        Label(group.expanded ? "Свернуть ответы" : "Ответы · \(count)",
                              systemImage: group.expanded ? "chevron.up" : "chevron.down")
                            .font(.gram(13, .semibold)).frame(minHeight: 32)
                    }.disabled(busy || editing != nil || replyTo != nil)
                }
            }
        }
        .padding(.leading, CGFloat(min(depth, 2)) * (depth == 1 ? 34 : 24))
        .padding(.horizontal, 16).padding(.vertical, 8)
        .overlay(alignment: .bottom) { Theme.line.frame(height: 0.5).padding(.leading, depth == 0 ? 62 : 98) }
        .contextMenu { options(item) }
    }

    @ViewBuilder private func options(_ item: Comment) -> some View {
        Button { reply(item) } label: { Label("Ответить", systemImage: "arrowshape.turn.up.left") }.disabled(busy)
        Button { UIPasteboard.general.string = item.content } label: { Label("Копировать", systemImage: "doc.on.doc") }
        if item.canEdit == true {
            Button {
                editing = item
                revision = item.content
                typing = true
            } label: { Label("Изменить", systemImage: "pencil") }.disabled(busy)
        }
        if item.canDelete == true {
            Button(role: .destructive) { deleting = item } label: { Label("Удалить", systemImage: "trash") }.disabled(busy)
        }
    }

    private func reply(_ item: Comment) {
        editing = nil
        replyTo = item
        typing = true
    }

    private func composer(sendAction: @escaping () -> Void) -> some View {
        let content = (editing == nil ? draft : revision).trimmingCharacters(in: .whitespacesAndNewlines)
        let length = content.unicodeScalars.count
        let disabled = busy || length == 0 || length > 1000 || content == editing?.content
        return VStack(spacing: 6) {
            if let failure {
                Button { self.failure = nil } label: {
                    Text(failure).font(.footnote).foregroundStyle(Theme.unread)
                }
            }
            if let target = editing ?? replyTo {
                HStack {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(editing == nil ? "Ответ · \(target.author?.name ?? "")" : "Редактирование")
                            .font(.gram(13, .semibold)).foregroundStyle(Theme.accent)
                        Text(target.content).lineLimit(1).font(.gram(12)).foregroundStyle(Theme.muted)
                    }
                    Spacer()
                    Button {
                        if editing != nil { editing = nil; revision = "" } else { replyTo = nil }
                    } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(Theme.muted).frame(width: 36, height: 36) }
                        .accessibilityLabel("Отменить").disabled(busy)
                }.padding(.horizontal, 12)
            }
            if length >= 900 {
                Text("\(length) / 1000").font(.gram(12)).foregroundStyle(length > 1000 ? Theme.unread : Theme.muted)
            }
            HStack(alignment: .bottom, spacing: 8) {
                TextField("Комментарий", text: editing == nil ? $draft : $revision, axis: .vertical)
                    .focused($typing).lineLimit(1...4).disabled(busy)
                    .padding(.horizontal, 16).padding(.vertical, 11)
                    .glass(RoundedRectangle(cornerRadius: 22, style: .continuous))
                Button(action: sendAction) {
                    Image(systemName: editing == nil ? "arrow.up" : "checkmark").font(.gram(18, .bold))
                        .frame(width: 44, height: 44)
                        .background(disabled ? Color.clear : Theme.accent, in: Circle()).glassCircle()
                }.buttonStyle(.plain).disabled(disabled)
                    .accessibilityLabel(editing == nil ? "Отправить комментарий" : "Сохранить изменения")
            }
        }
        .padding(.horizontal, 10).padding(.vertical, 6)
        .background(.ultraThinMaterial)
    }

    private func reload(_ order: CommentOrder? = nil) async {
        guard !busy, editing == nil, replyTo == nil else { return }
        busy = true
        failure = nil
        defer { busy = false }
        do {
            var next = Discussion(postID: post.id, order: order ?? thread.order)
            let page = try await API.shared.get(next.path(), as: CommentPage.self)
            try Task.checkCancellation()
            next.receive(page)
            if Demo.enabled && Demo.screen == "discussion", let root = page.comments.first {
                let replies = try await API.shared.get(next.path(root.id), as: CommentPage.self)
                next.receive(replies, under: root.id)
            }
            thread = next
            if !Demo.enabled { await refreshPost() }
        } catch { if !Task.isCancelled { failure = error.localizedDescription } }
    }

    private func more(_ parent: String) async {
        guard !busy else { return }
        busy = true
        failure = nil
        defer { busy = false }
        do {
            let page = try await API.shared.get(thread.path(parent), as: CommentPage.self)
            withAnimation(motion.layout) { thread.receive(page, under: parent) }
            if !parent.isEmpty && thread.branch(parent).ids.isEmpty {
                failure = "Нет доступных ответов"
            }
        } catch { if !Task.isCancelled { failure = error.localizedDescription } }
    }

    private func send() async -> String? {
        let text = (editing == nil ? draft : revision).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !busy, !text.isEmpty, text.unicodeScalars.count <= 1000 else { return nil }
        busy = true
        failure = nil
        defer { busy = false }
        do {
            if let editing {
                let fresh = try await API.shared.patch("/api/comments/\(editing.id)", CommentInput(content: text), as: Comment.self)
                withAnimation(motion.feedback) { thread.update(fresh) }
                self.editing = nil
                revision = ""
                typing = false
                return fresh.id
            }
            let payload = CommentInput(content: text, parentId: replyTo?.id)
            let fresh = try await API.shared.post("/api/feed/\(post.id)/comments/native", payload, as: Comment.self)
            draft = ""
            replyTo = nil
            typing = false
            withAnimation(motion.layout) { thread.insert(fresh) }
            await refreshPost()
            return fresh.id
        } catch { failure = error.localizedDescription; return nil }
    }

    private func remove(_ item: Comment) async {
        guard !busy && item.canDelete == true else { return }
        busy = true
        failure = nil
        defer { busy = false }
        do {
            try await API.shared.delete("/api/comments/\(item.id)")
            let gone = thread.remove(item.id)
            if let replyTo, gone.contains(replyTo.id) { self.replyTo = nil }
            if let editing, gone.contains(editing.id) { self.editing = nil; revision = "" }
            await refreshPost()
        } catch { failure = error.localizedDescription }
    }

    private func like(_ item: Comment) async {
        guard !busy else { return }
        busy = true
        failure = nil
        defer { busy = false }
        do {
            let fresh = try await API.shared.post("/api/comments/\(item.id)/like", as: Comment.self)
            withAnimation(motion.feedback) { thread.update(fresh) }
        } catch { failure = error.localizedDescription }
    }

    private func refreshPost() async {
        if let updated = try? await API.shared.get("/api/feed/\(post.id)", as: Post.self) {
            PostChange.updated(updated).publish()
        }
    }
}
