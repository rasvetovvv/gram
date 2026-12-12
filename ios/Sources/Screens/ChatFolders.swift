import SwiftUI

extension Notification.Name {
    static let gramFoldersUpdated = Notification.Name("gram.chat.folders")
}

struct ChatFoldersView: View {
    @State private var folders: [ChatFolder] = []
    @State private var chats: [Chat] = []
    @State private var title = ""
    @State private var loading = true
    @State private var busy = false
    @State private var removing: ChatFolder?
    @State private var problem: String?
    @State private var selected: String?

    private var name: String { title.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        List {
            Section {
                HStack {
                    TextField("Название папки", text: $title)
                    Button("Создать") { Task { await create() } }
                        .buttonStyle(.borderless)
                        .disabled(name.isEmpty || name.unicodeScalars.count > 40)
                }
            } footer: {
                Text("Папки видны только вам. Один чат может быть в нескольких папках.")
            }
            if let problem { Text(problem).foregroundStyle(Theme.unread) }
            if loading { ProgressView() }
            else if folders.isEmpty {
                ContentUnavailableView("Папок пока нет", systemImage: "folder",
                    description: Text("Создайте первую папку и выберите для неё чаты."))
            } else {
                Section("Мои папки") {
                    ForEach(folders) { item in
                        Button { selected = item.id } label: {
                            HStack {
                                Image(systemName: "folder.fill").foregroundStyle(Theme.accent)
                                Text(item.title).font(.gram(16, .semibold))
                                Spacer()
                                if item.unreadCount > 0 {
                                    Text("\(item.unreadCount)").font(.gram(12, .bold)).foregroundStyle(.white)
                                        .padding(.horizontal, 7).frame(height: 22).background(Theme.accent, in: Capsule())
                                }
                                Text("\(item.chatIds.count)").foregroundStyle(Theme.muted)
                                Image(systemName: "chevron.right").font(.caption).foregroundStyle(Theme.muted)
                            }.contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .swipeActions { Button("Удалить", role: .destructive) { removing = item } }
                    }
                }
            }
        }
        .disabled(busy)
        .navigationTitle("Папки чатов").navigationBarTitleDisplayMode(.inline)
        .navigationDestination(item: $selected) { id in
            if let item = folders.first(where: { $0.id == id }) {
                FolderMembers(folder: item, chats: chats) { folder in
                    if let i = folders.firstIndex(where: { $0.id == folder.id }) { folders[i] = folder }
                    notify()
                }
            }
        }
        .confirmationDialog("Удалить папку? Переписки сохранятся.", isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }), titleVisibility: .visible, presenting: removing) { folder in
            Button("Удалить папку", role: .destructive) { Task { await remove(folder) } }
        }
        .task { await load() }
        .refreshable { await load() }
    }

    private func notify() {
        NotificationCenter.default.post(name: .gramFoldersUpdated, object: folders)
    }

    private func load() async {
        defer { loading = false }
        do {
            async let groups = API.shared.get("/api/chats/folders", as: [ChatFolder].self)
            async let conversations = API.shared.get("/api/chats", as: [Chat].self)
            let (loaded, all) = try await (groups, conversations)
            guard !Task.isCancelled else { return }
            chats = all
            folders = loaded
            problem = nil
            notify()
        } catch { if !Task.isCancelled { problem = error.localizedDescription } }
    }

    private func create() async {
        guard !busy && !name.isEmpty else { return }
        busy = true
        defer { busy = false }
        do {
            let item = try await API.shared.post("/api/chats/folders", GroupName(title: name), as: ChatFolder.self)
            title = ""
            folders.append(item)
            problem = nil
            notify()
            selected = item.id
        } catch { problem = error.localizedDescription }
    }

    private func remove(_ item: ChatFolder) async {
        busy = true
        defer { busy = false }
        do {
            try await API.shared.delete("/api/chats/folders/\(item.id)")
            folders.removeAll { $0.id == item.id }
            problem = nil
            notify()
        } catch { problem = error.localizedDescription }
    }
}

private struct FolderMembers: View {
    @State var folder: ChatFolder
    let chats: [Chat]
    let changed: (ChatFolder) -> Void
    @State private var query = ""
    @State private var pending: String?
    @State private var problem: String?

    var body: some View {
        List {
            SearchField(text: $query)
            if let problem { Text(problem).foregroundStyle(Theme.unread) }
            Section("Выбрано · \(folder.chatIds.count)") {
                ForEach(chats.filter { query.isEmpty || $0.displayTitle.localizedCaseInsensitiveContains(query) }) { chat in
                    let active = folder.chatIds.contains(chat.id)
                    Button { Task { await toggle(chat, active: active) } } label: {
                        HStack(spacing: 12) {
                            AvatarView(url: chat.avatar, name: chat.displayTitle, size: 40)
                            Text(chat.displayTitle).font(.gram(16, .medium)).lineLimit(1)
                            Spacer()
                            if pending == chat.id { ProgressView() }
                            else { Image(systemName: active ? "checkmark.circle.fill" : "circle")
                                .font(.title3).foregroundStyle(active ? Theme.accent : Theme.muted) }
                        }.contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .disabled(pending != nil).accessibilityAddTraits(active ? .isSelected : [])
                }
            }
        }.navigationTitle(folder.title).navigationBarTitleDisplayMode(.inline)
    }

    private func toggle(_ chat: Chat, active: Bool) async {
        guard pending == nil else { return }
        pending = chat.id
        defer { pending = nil }
        let path = "/api/chats/folders/\(folder.id)/chats/\(chat.id)"
        do {
            if active { folder = try await API.shared.delete(path, as: ChatFolder.self) }
            else { folder = try await API.shared.put(path, Empty(), as: ChatFolder.self) }
            problem = nil
            changed(folder)
        } catch { problem = error.localizedDescription }
    }
}
