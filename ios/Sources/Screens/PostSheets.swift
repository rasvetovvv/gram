import SwiftUI

enum PostPanel: String, Identifiable {
    case edit, report, viewers, send
    var id: String { rawValue }
}

struct PostForm: View {
    let post: Post
    let reporting: Bool
    let done: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var content: String
    @State private var sensitive: Bool
    @State private var reason = "spam"
    @State private var busy = false
    @State private var errorText: String?

    private let reasons = [
        ("spam", "Спам"), ("abuse", "Оскорбления и травля"), ("adult", "Контент 18+"),
        ("fraud", "Мошенничество"), ("violence", "Насилие"), ("other", "Другое")
    ]

    init(post: Post, reporting: Bool, done: @escaping (String) -> Void) {
        self.post = post
        self.reporting = reporting
        self.done = done
        _content = State(initialValue: reporting ? "" : post.content ?? "")
        _sensitive = State(initialValue: post.sensitive == true)
    }

    private var limit: Int { reporting ? 300 : 4096 }
    private var invalid: Bool {
        if busy || content.unicodeScalars.count > limit { return true }
        if reporting { return false }
        if content == (post.content ?? "") && sensitive == (post.sensitive == true) { return true }
        return content.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty &&
            post.picture == nil && post.videoUrl == nil && post.fileUrl == nil && post.linkUrl == nil
    }

    var body: some View {
        NavigationStack {
            Form {
                if reporting {
                    Section("Причина жалобы") {
                        ForEach(reasons, id: \.0) { item in
                            Button { reason = item.0 } label: {
                                HStack {
                                    Text(item.1).foregroundStyle(.primary)
                                    Spacer()
                                    if item.0 == reason {
                                        Image(systemName: "checkmark").foregroundStyle(Theme.accent)
                                    }
                                }.contentShape(Rectangle())
                            }.buttonStyle(.plain)
                            .accessibilityAddTraits(reason == item.0 ? .isSelected : [])
                        }
                    }
                }
                Section {
                    TextField(reporting ? "Комментарий по желанию" : "Текст публикации", text: $content, axis: .vertical)
                        .lineLimit(3...12)
                    if !reporting, post.picture != nil || post.videoUrl != nil {
                        Toggle("Скрывать медиа под отметкой 18+", isOn: $sensitive)
                    }
                } footer: {
                    Text("\(content.unicodeScalars.count) / \(limit)")
                        .foregroundStyle(content.unicodeScalars.count > limit ? Theme.unread : Theme.muted)
                }
                if let errorText { Text(errorText).foregroundStyle(Theme.unread) }
            }
            .disabled(busy)
            .navigationTitle(reporting ? "Жалоба на пост" : "Изменить пост")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Отмена") { dismiss() }.disabled(busy) }
                ToolbarItem(placement: .confirmationAction) {
                    Button(reporting ? "Отправить" : "Готово") { Task { await submit() } }.disabled(invalid)
                }
            }
        }
        .interactiveDismissDisabled(busy)
    }

    private func submit() async {
        guard !invalid else { return }
        busy = true
        defer { busy = false }
        let text = content.trimmingCharacters(in: .whitespacesAndNewlines)
        do {
            let path = "/api/feed/\(post.id)"
            if reporting {
                let data = PostComplaint(reason: reason, comment: text.isEmpty ? nil : text)
                _ = try await API.shared.post(path + "/report", data, as: Ignored.self)
                done("Жалоба отправлена на проверку")
            } else {
                let data = PostRewrite(content: text, sensitive: sensitive)
                let updated = try await API.shared.patch(path, data, as: Post.self)
                PostChange.updated(updated).publish()
                done("Изменения сохранены")
            }
            dismiss()
        } catch { errorText = error.localizedDescription }
    }
}

struct PostReaders: View {
    let id: String
    @State private var readers: [User]?
    @State private var errorText: String?
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Group {
                if let readers {
                    if readers.isEmpty {
                        ContentUnavailableView("Зрителей пока нет", systemImage: "eye",
                            description: Text("Здесь появятся люди, которые видели публикацию."))
                    } else {
                        List {
                            Section {
                                ForEach(readers) { user in
                                    NavigationLink(value: user.username) {
                                        HStack(spacing: 12) {
                                            AvatarView(url: user.avatarUrl, name: user.name, size: 42)
                                            VStack(alignment: .leading, spacing: 4) {
                                                NameLine(user: user)
                                                Text("@\(user.username)").font(.gram(13)).foregroundStyle(Theme.muted)
                                            }
                                        }
                                    }
                                }
                            } footer: {
                                Text("До 100 последних зрителей. Повторные просмотры учитываются один раз.")
                            }
                        }
                    }
                } else if let errorText {
                    VStack { Text(errorText); Button("Повторить") { Task { await load() } } }.padding()
                } else { ProgressView() }
            }
            .navigationTitle("Кто смотрел")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Готово") { dismiss() } } }
            .navigationDestination(for: String.self) { ProfileView(username: $0) }
            .modifier(PostDestinations())
            .task { await load() }
        }
    }

    private func load() async {
        errorText = nil
        do { readers = try await API.shared.get("/api/feed/\(id)/viewers?limit=100") }
        catch { if !Task.isCancelled { errorText = error.localizedDescription } }
    }
}

struct PostForward: View {
    let id: String
    let done: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var query = ""
    @State private var comment = ""
    @State private var matches: PostAudience?
    @State private var selected: [PostAudience.Target] = []
    @State private var sending = false
    @State private var searchProblem: String?
    @State private var sendProblem: String?
    @State private var confirmChannel = false

    var body: some View {
        NavigationStack {
            VStack(spacing: 10) {
                SearchField(text: $query, prompt: "Чат, имя, канал или сообщество").padding(.horizontal, 16)
                if !selected.isEmpty {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(selected, id: \.destination) { target in
                                Button { toggle(target) } label: {
                                    HStack(spacing: 6) {
                                        Text(target.name).lineLimit(1)
                                        Image(systemName: "xmark.circle.fill")
                                    }
                                    .font(.gram(14, .semibold)).padding(.horizontal, 12).frame(height: 36)
                                    .background(Theme.accent.opacity(0.16), in: Capsule())
                                }
                                .accessibilityLabel("Убрать \(target.name)")
                            }
                        }.padding(.horizontal, 16)
                    }
                }
                results.frame(maxHeight: .infinity)
                compose
            }
            .background(Theme.canvas)
            .disabled(sending)
            .navigationTitle("Отправить в GRAM")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Отмена") { dismiss() }.disabled(sending) } }
            .task(id: query) { await search() }
            .confirmationDialog("Опубликовать ссылку?", isPresented: $confirmChannel, titleVisibility: .visible) {
                Button("Отправить всем выбранным") { Task { await send() } }
            } message: {
                Text(selected.filter(\.publishes).map { ($0.kind == "broadcast" ? "Канал · " : "Сообщество · ") + $0.name }.joined(separator: "\n"))
            }
        }
        .interactiveDismissDisabled(sending)
    }

    @ViewBuilder private var results: some View {
        if let matches {
            if matches.channels.isEmpty && (matches.broadcasts ?? []).isEmpty && matches.people.isEmpty && matches.conversations.isEmpty {
                ContentUnavailableView("Никого не найдено", systemImage: "magnifyingglass",
                                       description: Text("Попробуйте другое имя или ник."))
            } else {
                List {
                    section("Чаты", matches.conversations)
                    section("Люди", matches.people)
                    section("Каналы", matches.broadcasts ?? [])
                    section("Сообщества", matches.channels)
                }
                .listStyle(.plain).scrollDismissesKeyboard(.interactively)
            }
        } else if let searchProblem {
            VStack { Text(searchProblem); Button("Повторить") { Task { await search() } } }.padding()
        } else { ProgressView() }
    }

    @ViewBuilder private func section(_ title: String, _ entries: [PostAudience.Target]) -> some View {
        if !entries.isEmpty {
            Section(title) {
                ForEach(entries, id: \.destination) { target in
                    let active = selected.contains { $0.destination == target.destination }
                    Button { toggle(target) } label: {
                        HStack(spacing: 12) {
                            AvatarView(url: target.avatarUrl, name: target.name, size: 44)
                            VStack(alignment: .leading, spacing: 3) {
                                Text(target.name).font(.gram(16, .semibold)).lineLimit(1)
                                if let handle = target.username, !handle.isEmpty {
                                    Text("@\(handle)").font(.gram(13)).foregroundStyle(Theme.muted)
                                }
                            }
                            Spacer()
                            Image(systemName: active ? "checkmark.circle.fill" : "circle")
                                .font(.system(size: 23)).foregroundStyle(active ? Theme.accent : Theme.muted)
                        }.contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .disabled(!active && selected.count >= 30)
                    .accessibilityAddTraits(active ? .isSelected : [])
                }
            }
        }
    }

    private var compose: some View {
        VStack(spacing: 8) {
            if let sendProblem { Text(sendProblem).foregroundStyle(Theme.unread) }
            if comment.unicodeScalars.count > 1000 { Text("Комментарий длиннее 1000 символов").foregroundStyle(Theme.unread) }
            HStack(alignment: .bottom, spacing: 10) {
                TextField("Комментарий", text: $comment, axis: .vertical)
                    .lineLimit(1...4).padding(12).background(Theme.surface, in: RoundedRectangle(cornerRadius: 21))
                Button {
                    if selected.contains(where: \.publishes) { confirmChannel = true }
                    else { Task { await send() } }
                } label: {
                    Group {
                        if sending { ProgressView() }
                        else { Image(systemName: "paperplane.fill") }
                    }
                    .foregroundStyle(.white).frame(width: 46, height: 46)
                    .background(selected.isEmpty ? Theme.tile : Theme.accent, in: Circle())
                }
                .accessibilityLabel("Отправить. Выбрано получателей: \(selected.count)")
                .disabled(selected.isEmpty || sending || comment.unicodeScalars.count > 1000)
            }
        }.padding(.horizontal).padding(.bottom, 8)
    }

    private func toggle(_ item: PostAudience.Target) {
        if selected.contains(where: { $0.destination == item.destination }) {
            selected.removeAll { $0.destination == item.destination }
        } else if selected.count < 30 { selected.append(item) }
    }

    private func search() async {
        matches = nil
        searchProblem = nil
        do {
            if !query.isEmpty { try await Task.sleep(for: .milliseconds(250)) }
            let q = String(query.prefix(100)).addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? ""
            let result = try await API.shared.get("/api/feed/share-targets?q=\(q)", as: PostAudience.self)
            if !Task.isCancelled { matches = result }
        } catch { if !Task.isCancelled { searchProblem = error.localizedDescription } }
    }

    private func send() async {
        guard !sending, !selected.isEmpty else { return }
        sending = true
        defer { sending = false }
        do {
            let text = comment.trimmingCharacters(in: .whitespacesAndNewlines)
            let request = PostDelivery(targets: selected.map(\.destination), comment: text.isEmpty ? nil : text)
            let result = try await API.shared.post("/api/feed/\(id)/share", request, as: DeliveryReceipt.self)
            done(result.replayed ? "Эта ссылка уже была отправлена" : "Ссылка отправлена. Получателей: \(result.sent)")
            dismiss()
        } catch { sendProblem = error.localizedDescription }
    }
}
