import SwiftUI
import PhotosUI
import UniformTypeIdentifiers
import UIKit

enum ChatFilter: String, CaseIterable, Identifiable {
    case all, personal, groups, channels, unread
    var id: String { rawValue }
    var title: String {
        switch self {
        case .all: "Все"
        case .personal: "Личные"
        case .groups: "Группы"
        case .channels: "Каналы"
        case .unread: "Непрочитанные"
        }
    }

    func matches(_ chat: Chat) -> Bool {
        switch self {
        case .all: true
        case .personal: chat.isGroup != true && chat.kind != "channel"
        case .groups: chat.isGroup == true && chat.kind != "channel"
        case .channels: chat.kind == "channel"
        case .unread: (chat.unreadCount ?? 0) > 0 || chat.markedUnread == true
        }
    }
}

/// The archive is its own screen, as in Android: chats moved there stay out of the main list.
enum ChatsRoute: Hashable { case archive }

/// «Чаты»: search at the top, folder chips, the archive row, then the conversations.
/// Long press a chat for the Android menu: pin, read, mute, archive, delete.
struct ChatsView: View {
    @Environment(\.gramMotion) private var motion
    @Namespace private var currentFilter
    @Binding var path: NavigationPath
    var archived = false
    @EnvironmentObject private var session: Session
    @State private var chats: [Chat] = []
    @State private var query = ""
    @State private var filter: ChatFilter = .all
    @State private var folders: [ChatFolder] = []
    @State private var folderID: String?
    @State private var managingFolders = false
    @State private var folderRevision = 0
    @State private var problem: String?
    @State private var loaded = false
    @State private var composing = false
    @State private var discovered: ChatInvitation?
    @State private var checkedAddress: ChannelAddress?
    private var lookupAddress: ChannelAddress? {
        guard !archived && folderID == nil && (filter == .all || filter == .channels) else { return nil }
        return ChannelAddress.search(query)
    }
    @State private var deleting: Chat?

    private var mine: [Chat] { chats.filter { ($0.archived == true) == archived } }
    private var archivedCount: Int { chats.filter { $0.archived == true }.count }

    private var visible: [Chat] {
        let custom = folders.first { $0.id == folderID }
        return mine.filter { custom?.chatIds.contains($0.id) ?? filter.matches($0) }
            .filter { query.isEmpty || $0.displayTitle.localizedCaseInsensitiveContains(query) || ($0.lastMessage ?? "").localizedCaseInsensitiveContains(query) }
    }

    var body: some View {
        List {
            if !archived {
                RootHeader(title: "Чаты") {
                    GlassIconButton(systemName: "square.and.pencil", label: "Новый чат") { composing = true }
                }
                .headerRow()
            }
            SearchField(text: $query).plainRow()
            if !archived {
                chips.plainRow()
            }
            if let problem { Text(problem).foregroundStyle(Theme.unread).listRowBackground(Color.clear) }
            if !archived && archivedCount > 0 && query.isEmpty && filter == .all && folderID == nil {
                HStack(spacing: 12) {
                        Image(systemName: "archivebox.fill").font(.gram(22)).foregroundStyle(.white)
                            .frame(width: 54, height: 54).background(Theme.tile, in: Circle())
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Архив").font(.gram(16, .semibold))
                            Text("\(archivedCount) чат(ов)").font(.gram(15)).foregroundStyle(Theme.muted)
                        }
                        Spacer()
                    }
                .rowLink(ChatsRoute.archive)
                .listRowBackground(Theme.canvas)
            }
            if let address = lookupAddress, checkedAddress == address, let discovered,
               !visible.contains(where: { $0.id == discovered.chatId }) {
                ChannelSearchResult(address: address, found: discovered)
            }
            if loaded && visible.isEmpty && problem == nil && (lookupAddress == nil || (checkedAddress == lookupAddress && discovered == nil)) {
                Text(archived ? "В архиве пусто." : folderID != nil && query.isEmpty ? "Нет активных чатов в папке." : filter == .channels && query.isEmpty ? "Создайте канал через карандаш или найдите его по адресу." : query.isEmpty ? "Здесь будут ваши переписки. Нажмите карандаш, чтобы начать чат." : "Ничего не найдено.")
                    .foregroundStyle(Theme.muted).listRowBackground(Color.clear)
            }
            ForEach(visible) { chat in
                ChatRow(chat: chat)
                    .rowLink(chat)
                    .listRowBackground(chat.pinned == true && !archived ? Theme.surface : Theme.canvas)
                    .listRowSeparatorTint(Theme.line)
                    .contextMenu { menu(for: chat) }
            }
            TabBarClearance().listRowBackground(Color.clear).listRowSeparator(.hidden)
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .scrollDismissesKeyboard(.immediately)
        .background(Theme.canvas)
        .navigationTitle(archived ? "Архив" : "Чаты")
        .toolbar(archived ? .automatic : .hidden, for: .navigationBar)
        .modifier(ChatDestinations(enabled: !archived, path: $path))
        .task { if Demo.enabled && ["newgroup","newchannel","launcher"].contains(Demo.screen) { composing = true } }
        .onReceive(NotificationCenter.default.publisher(for: .gramFoldersUpdated)) { event in
            if let fresh = event.object as? [ChatFolder] { setFolders(fresh) }
        }
        .sheet(isPresented: $managingFolders) {
            NavigationStack {
                ChatFoldersView().toolbar {
                    ToolbarItem(placement: .confirmationAction) { Button("Готово") { managingFolders = false } }
                }
            }
        }
        .sheet(isPresented: $composing) {
            NewChatView { chat in
                composing = false
                if chat.isChannel {
                    query = ""
                    filter = .all
                    folderID = nil
                    chats.removeAll { $0.id == chat.id }
                    chats.insert(chat, at: 0)
                }
                path.append(chat)
            }
            .environmentObject(session)
        }
        .confirmationDialog(deleting?.isChannel == true ? "Очистить историю у себя?" : "Удалить чат?", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }), titleVisibility: .visible) {
            Button("Удалить", role: .destructive) {
                if let chat = deleting { Task { await remove(chat) } }
            }
        } message: {
            Text(deleting?.isChannel == true ? "Вы останетесь подписчиком. Новые публикации снова появятся в чатах." : "Переписка исчезнет из вашего списка.")
        }
        .refreshable { await load() }
        .task { await poll() }
        .task(id: lookupAddress) {
            checkedAddress = nil
            discovered = nil
            guard let address = lookupAddress else { return }
            do {
                try await Task.sleep(for: .milliseconds(350))
                let result = try await API.shared.get(address.endpoint, as: ChatInvitation.self)
                if !Task.isCancelled {
                    discovered = result
                    checkedAddress = address
                }
            } catch { if !Task.isCancelled { checkedAddress = address } }
        }
    }

    private var chips: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 6) {
                ForEach(ChatFilter.allCases) { item in
                    chip(item.title, active: folderID == nil && filter == item) {
                        folderID = nil
                        filter = item
                    }
                }
                ForEach(folders) { item in
                    chip(item.title + (item.unreadCount > 0 ? " · \(item.unreadCount)" : ""), active: folderID == item.id) {
                        folderID = item.id
                    }
                }
                Button { managingFolders = true } label: {
                    Image(systemName: "folder.badge.plus").frame(width: 44, height: 34)
                        .background(Theme.surface, in: Capsule())
                }.accessibilityLabel("Управление папками")
            }
        }
        .scrollIndicators(.hidden)
    }

    private func chip(_ title: String, active: Bool, action: @escaping () -> Void) -> some View {
        Button { withAnimation(motion.layout) { action() } } label: {
            Text(title).font(.gram(14, .semibold)).lineLimit(1)
                .padding(.horizontal, 14).frame(height: 34)
                .foregroundStyle(active ? .white : Theme.muted)
                .background {
                    Capsule().fill(Theme.surface)
                    if active {
                        Capsule().fill(Theme.accent).matchedGeometryEffect(id: "filter", in: currentFilter)
                    }
                }
        }.buttonStyle(GramPress()).accessibilityAddTraits(active ? .isSelected : [])
    }

    private func setFolders(_ items: [ChatFolder]) {
        folderRevision += 1
        folders = items
        if let folderID, !items.contains(where: { $0.id == folderID }) {
            self.folderID = nil
            filter = .all
        }
    }

    private func toggleFolder(_ item: ChatFolder, chat: Chat) async {
        let path = "/api/chats/folders/\(item.id)/chats/\(chat.id)"
        do {
            let result: ChatFolder
            if item.chatIds.contains(chat.id) { result = try await API.shared.delete(path, as: ChatFolder.self) }
            else { result = try await API.shared.put(path, Empty(), as: ChatFolder.self) }
            setFolders(folders.map { $0.id == item.id ? result : $0 })
        } catch { problem = error.localizedDescription }
    }

    @ViewBuilder
    private func menu(for chat: Chat) -> some View {
        if !archived {
            Menu {
                ForEach(folders) { item in
                    Button { Task { await toggleFolder(item, chat: chat) } } label: {
                        Label(item.title, systemImage: item.chatIds.contains(chat.id) ? "checkmark" : "folder")
                    }
                }
                Button("Управление папками") { managingFolders = true }
            } label: { Label("Папки", systemImage: "folder") }
            Button { Task { await update(chat, ChatStateInput(pinned: chat.pinned != true)) } } label: {
                Label(chat.pinned == true ? "Открепить" : "Закрепить", systemImage: chat.pinned == true ? "pin.slash" : "pin")
            }
        }
        let unread = (chat.unreadCount ?? 0) > 0 || chat.markedUnread == true
        Button {
            Task {
                if unread {
                    _ = try? await API.shared.post("/api/chats/\(chat.id)/read", as: Ignored.self)
                    await update(chat, ChatStateInput(markedUnread: false))
                } else {
                    await update(chat, ChatStateInput(markedUnread: true))
                }
            }
        } label: {
            Label(unread ? "Прочитано" : "Непрочитано", systemImage: unread ? "envelope.open" : "envelope.badge")
        }
        Button { Task { await update(chat, ChatStateInput(muted: chat.muted != true)) } } label: {
            Label(chat.muted == true ? "Включить звук" : "Без звука", systemImage: chat.muted == true ? "bell" : "bell.slash")
        }
        Button { Task { await update(chat, ChatStateInput(archived: !archived)) } } label: {
            Label(archived ? "Вернуть из архива" : "В архив", systemImage: archived ? "tray.and.arrow.up" : "archivebox")
        }
        Button(role: .destructive) { deleting = chat } label: {
            Label(chat.isChannel ? "Очистить у меня" : "Удалить", systemImage: "trash")
        }
    }

    private func poll() async {
        while !Task.isCancelled {
            await load()
            try? await Task.sleep(nanoseconds: 8_000_000_000)
        }
    }

    private func load() async {
        do {
            let fresh = try await API.shared.get("/api/chats", as: [Chat].self)
            if !archived && (!loaded || fresh != chats || managingFolders) {
                let revision = folderRevision
                if let items = try? await API.shared.get("/api/chats/folders", as: [ChatFolder].self), revision == folderRevision {
                    setFolders(items)
                }
            }
            if fresh != chats { chats = fresh }
            problem = nil
            session.unreadChats = fresh.filter { $0.archived != true && $0.muted != true && (($0.unreadCount ?? 0) > 0 || $0.markedUnread == true) }.count
        } catch {
            if !(error is CancellationError) { problem = error.localizedDescription }
        }
        loaded = true
    }

    private func update(_ chat: Chat, _ change: ChatStateInput) async {
        do {
            let fresh = try await API.shared.patch("/api/chats/\(chat.id)/state", change, as: Chat.self)
            if let index = chats.firstIndex(where: { $0.id == chat.id }) { chats[index] = fresh }
            await load()
        } catch { problem = error.localizedDescription }
    }

    private func remove(_ chat: Chat) async {
        do {
            try await API.shared.delete("/api/chats/\(chat.id)")
            chats.removeAll { $0.id == chat.id }
        } catch { problem = error.localizedDescription }
        deleting = nil
    }
}

/// Where the chat list's links go. Declared once, at the root of the «Чаты» stack.
private struct ChatDestinations: ViewModifier {
    let enabled: Bool
    @Binding var path: NavigationPath

    func body(content: Content) -> some View {
        if enabled {
            content
                .navigationDestination(for: Chat.self) { ChatView(chat: $0) }
                .navigationDestination(for: ChatsRoute.self) { _ in ChatsView(path: $path, archived: true) }
                .navigationDestination(for: String.self) { ProfileView(username: $0) }
                .modifier(PostDestinations())
        } else {
            content
        }
    }
}

struct ChatRow: View {
    let chat: Chat
    var body: some View {
        HStack(spacing: 12) {
            AvatarView(url: chat.avatar, name: chat.displayTitle, size: 54, online: chat.other?.isOnline == true && chat.isGroup != true)
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 4) {
                    if chat.isChannel { Image(systemName: "megaphone.fill").font(.gram(12)).foregroundStyle(Theme.muted) }
                    if chat.kind == "secret" || chat.isSecret == true {
                        Image(systemName: "lock.fill").font(.gram(12)).foregroundStyle(Theme.online)
                    }
                    if chat.isGroup != true, let other = chat.other {
                        NameLine(user: { var copy = other; copy.displayName = chat.displayTitle; return copy }(), size: 16)
                    } else {
                        Text(chat.displayTitle).font(.gram(16, .semibold)).lineLimit(1)
                    }
                    if chat.muted == true { Image(systemName: "speaker.slash.fill").font(.gram(11)).foregroundStyle(Theme.muted) }
                    Spacer()
                    Text(DateText.short(chat.updatedAt)).font(.gram(14)).foregroundStyle(Theme.muted)
                }
                HStack(alignment: .top) {
                    Text(chat.lastMessage ?? "").font(.gram(15)).foregroundStyle(Theme.muted).lineLimit(2)
                    Spacer()
                    if let unread = chat.unreadCount, unread > 0 {
                        Text("\(unread)").font(.gram(13, .semibold))
                            .padding(.horizontal, 7).frame(minWidth: 22, minHeight: 22)
                            .background(chat.muted == true ? Color.white.opacity(0.22) : Theme.accent, in: Capsule())
                    } else if chat.markedUnread == true {
                        Circle().fill(Theme.accent).frame(width: 12, height: 12).padding(.top, 4)
                    } else if chat.pinned == true {
                        Image(systemName: "pin.fill").font(.gram(13)).foregroundStyle(Theme.muted).rotationEffect(.degrees(45))
                    }
                }
            }
        }
        .padding(.vertical, 4)
    }
}

/// «Новый чат»: Saved Messages, then people — search results or the ones you follow.
struct NewChatView: View {
    let open: (Chat) -> Void
    @State private var creatingChannel = Demo.enabled && Demo.screen == "newchannel"
    @State private var creatingGroup = Demo.enabled && Demo.screen == "newgroup"
    @EnvironmentObject private var session: Session
    @Environment(\.dismiss) private var dismiss
    @State private var query = ""
    @State private var people: [User] = []
    @State private var following: [User] = []
    @State private var problem: String?

    var body: some View {
        NavigationStack {
            List {
                SearchField(text: $query, prompt: "Кому написать").plainRow()
                if let problem { Text(problem).foregroundStyle(Theme.unread).listRowBackground(Color.clear) }
                if query.isEmpty {
                    Button { creatingGroup = true } label: {
                        HStack(spacing: 12) {
                            Image(systemName: "person.2.fill").font(.gram(18))
                                .frame(width: 46, height: 46).background(Theme.tile, in: Circle())
                            Text("Новая группа").font(.gram(16, .semibold))
                            Spacer()
                            Image(systemName: "chevron.right").font(.gram(13, .semibold)).foregroundStyle(Theme.muted)
                        }.contentShape(Rectangle())
                    }.buttonStyle(.plain).listRowBackground(Theme.canvas)
                    Button { creatingChannel = true } label: {
                        HStack(spacing: 12) {
                            Image(systemName: "megaphone.fill").font(.gram(18)).foregroundStyle(.white)
                                .frame(width: 46, height: 46).background(Theme.accent.gradient, in: Circle())
                            Text("Новый канал").font(.gram(16, .semibold))
                            Spacer()
                            Image(systemName: "chevron.right").font(.gram(13, .semibold)).foregroundStyle(Theme.muted)
                        }.contentShape(Rectangle())
                    }.buttonStyle(.plain).listRowBackground(Theme.canvas).accessibilityIdentifier("channel.new")
                    Button { Task { await start("/api/chats/saved") } } label: {
                        HStack(spacing: 12) {
                            Image(systemName: "bookmark.fill").font(.gram(20)).foregroundStyle(.white)
                                .frame(width: 46, height: 46).background(Theme.accent, in: Circle())
                            Text("Избранное").font(.gram(16, .semibold))
                        }
                    }
                    .listRowBackground(Theme.canvas)
                }
                Section(query.isEmpty ? "Подписки" : "Люди") {
                    ForEach(query.isEmpty ? following : people) { person in
                        Button { Task { await start("/api/chats/direct/\(person.username)") } } label: { PersonRow(user: person) }
                            .listRowBackground(Theme.canvas)
                    }
                }
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .background(Theme.canvas)
            .navigationDestination(isPresented: $creatingGroup) { GroupEditor(complete: open) }
            .navigationDestination(isPresented: $creatingChannel) { ChannelEditor(complete: open) }
            .navigationTitle("Новый чат")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { Button("Отмена") { dismiss() } }
            }
            .task {
                guard let me = session.me else { return }
                following = (try? await API.shared.get("/api/users/\(me.username)/following", as: [User].self)) ?? []
            }
            .task(id: query) {
                guard query.count >= 2 else { people = []; return }
                try? await Task.sleep(nanoseconds: 300_000_000)
                let encoded = query.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? query
                people = (try? await API.shared.get("/api/search?q=\(encoded)", as: SearchResults.self))?.people ?? []
            }
        }
        .presentationDetents([.large])
        .preferredColorScheme(.dark)
    }

    private func start(_ path: String) async {
        do { open(try await API.shared.post(path, as: Chat.self)) }
        catch { problem = error.localizedDescription }
    }
}

/// The visible conversation owns its history, draft, selection and sheet state.
struct ChatView: View {
    @Environment(\.gramMotion) private var motion
    @Namespace private var photoZoom
    @State var chat: Chat
    @AppStorage(ChatDesign.key) private var savedDesign = Data()
    private var design: ChatDesign { ChatDesign.read(savedDesign, premium: account.me?.isPremium == true) }
    @State private var messages: [Message] = []
    @State private var draft = ""
    @State private var problem: String?
    @State private var receipt: String?
    @State private var sending = false
    @State private var replyTo: Message?
    @State private var editing: Message?
    @State private var originalDraft = ""
    @State private var forwarding: Message?
    @State private var deleting: Message?
    @State private var photo: PhotosPickerItem?
    @State private var addingPhoto = false
    @State private var addingDocument = false
    @State private var makingPoll = false
    @State private var makingVoice = false
    @State private var showingInfo = false
    @State private var openedDemo = false
    @State private var changingSound = false
    @State private var nextRoleCheck: Date = .distantPast
    @State private var opened: ChatDetails.Attachment?
    @State private var photos: PhotoAlbum?
    @State private var galleryCommand: GalleryCommand?
    @State private var jumpTo: String?
    @State private var destination: String?
    @State private var scanned = 0
    @State private var highlighted: String?
    @State private var searching = false
    @State private var query = ""
    @State private var match = 0
    @State private var olderAvailable = false
    @State private var loadingOlder = false
    @State private var tailVisible = true
    @State private var pending = false
    @State private var revision = 0
    @State private var sendKey = UUID()
    @State private var personalSignature = false
    @State private var retrySignature: String?
    private var sendAs: String? {
        guard chat.isChannel else { return nil }
        return personalSignature && chat.isOwner == true ? "self" : "channel"
    }
    @State private var retryText: String?
    @State private var retryReply: String?
    @State private var changing = Set<String>()
    @EnvironmentObject private var account: Session
    @FocusState private var typing: Bool
    @State private var keyboardTop = CGFloat.greatestFiniteMagnitude
    @Environment(\.scenePhase) private var phase
    static let quickReactions = ["❤️", "👍", "🔥", "😂", "😮", "😢", "🎉", "👎"]
    private var path: String { "/api/chats/\(chat.id)" }
    private var found: [String] {
        guard searching, !query.isEmpty else { return [] }
        return messages.reversed().filter { $0.summary.localizedCaseInsensitiveContains(query) }.map(\.id)
    }

    var body: some View {
        Group {
            if chat.secret {
                ContentUnavailableView("Секретный чат", systemImage: "lock.fill",
                    description: Text("Сквозное шифрование для этого чата на iPhone ещё не подключено."))
            } else {
                GeometryReader { viewport in
                    // The horizontal section pager can absorb the system keyboard inset.
                    // Cover only the part still inside the chat after SwiftUI has resized it.
                    let overlap = max(0, viewport.frame(in: .global).maxY - keyboardTop)
                    VStack(spacing: 0) {
                        history.frame(maxHeight: .infinity)
                        composer.fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(.bottom, overlap)
                    .frame(width: viewport.size.width, height: viewport.size.height, alignment: .bottom)
                }
                .background { ChatWallpaperView(design: design).ignoresSafeArea() }
                .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillChangeFrameNotification)) { note in
                    guard let end = note.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect else { return }
                    let duration = (note.userInfo?[UIResponder.keyboardAnimationDurationUserInfoKey] as? NSNumber)?.doubleValue ?? 0
                    let curve: Animation? = duration > 0 && !motion.reduced
                        ? .timingCurve(0.25, 0.1, 0.25, 1, duration: duration) : nil
                    withAnimation(curve) { keyboardTop = end.minY }
                }
                .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillHideNotification)) { _ in
                    keyboardTop = .greatestFiniteMagnitude
                }
                .task(id: phase) { if phase == .active { await poll() } }
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .principal) {
                Button { showingInfo = true } label: { title }.buttonStyle(.plain).disabled(chat.secret)
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    withAnimation(motion.layout) { searching.toggle(); query = ""; match = 0 }
                } label: {
                    Image(systemName: searching ? "xmark" : "magnifyingglass")
                }.disabled(chat.secret).accessibilityLabel(searching ? "Закрыть поиск" : "Поиск по чату")
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button { showingInfo = true } label: {
                    AvatarView(url: chat.avatar, name: chat.displayTitle, size: 36)
                }.accessibilityLabel("О чате").accessibilityIdentifier("chat.info").disabled(chat.secret)
            }
        }
        .onChange(of: showingInfo) { _, visible in
            if !visible { Task { await load() } }
        }
        .navigationDestination(isPresented: $showingInfo) {
            ConversationInfo(initial: chat, changed: { chat = $0 }) { id in
                showingInfo = false
                locate(id)
            }
        }
        .task {
            guard Demo.enabled, !openedDemo else { return }
            openedDemo = true
            if ["info","channelinfo"].contains(Demo.screen) { showingInfo = true }
            if Demo.screen == "voice" { makingVoice = true }
            if Demo.screen == "viewer" {
                await load()
                photos = PhotoAlbum.messages(messages, selected: "f2", title: chat.displayTitle)
            }
            if Demo.screen == "keyboard" {
                try? await Task.sleep(for: .milliseconds(1400))
                guard !Task.isCancelled else { return }
                draft = "Договорились!"
                typing = true
            }
            if Demo.screen == "transfer" {
                await load()
                forwarding = messages.first
            }
        }
        .sheet(item: $forwarding) { message in
            MessageForwardSheet(chatID: chat.id, message: message) { receipt = $0 }
        }
        .sheet(item: $opened) { file in SharedMedia(file: file) }
        .fullScreenCover(item: $photos, onDismiss: finishGallery) { album in
            PhotoViewer(album: album) { galleryCommand = $0 }
                .gramPhotoDestination(album.items[album.start].id, in: photoZoom, reduced: motion.reduced)
        }
        .sheet(isPresented: $makingVoice) {
            VoiceComposer(chatID: chat.id, replyID: replyTo?.id, sendAs: sendAs) { sent in
                personalSignature = false
                replyTo = nil
                upsert(sent, append: true)
            }
        }
        .sheet(isPresented: $makingPoll) {
            ChatPollEditor(chatID: chat.id, replyID: replyTo?.id, sendAs: sendAs) { sent in
                personalSignature = false
                replyTo = nil
                upsert(sent, append: true)
            }
        }
        .photosPicker(isPresented: $addingPhoto, selection: $photo, matching: .images)
        .onChange(of: photo) { _, value in if let value { Task { await sendPhoto(value) } } }
        .fileImporter(isPresented: $addingDocument, allowedContentTypes: [.data]) { result in
            switch result {
            case .success(let url): Task { await sendDocument(url) }
            case .failure(let error): problem = error.localizedDescription
            }
        }
        .confirmationDialog("Удалить сообщение?", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }), titleVisibility: .visible, presenting: deleting) { item in
            Button("Удалить у меня", role: .destructive) { Task { await remove(item, scope: "me") } }
            if item.isMine == true && item.service != true && chat.writable {
                Button("Удалить у всех", role: .destructive) { Task { await remove(item, scope: "all") } }
            }
        }
    }

    private var history: some View {
        let ids = found
        let currentDesign = design
        let hit = searching ? (ids.indices.contains(match) ? ids[match] : nil) : highlighted
        let photoPaths = Dictionary(messages.compactMap { row -> (String, String)? in
            guard let url = row.mediaUrl, row.mediaKind == nil || row.mediaKind == "image" else { return nil }
            return (row.id, url)
        }, uniquingKeysWith: { first, _ in first })
        return ScrollViewReader { proxy in
            VStack(spacing: 0) {
                if searching { searchBar(proxy).transition(motion.inset) }
                if destination != nil {
                    HStack(spacing: 10) {
                        ProgressView().controlSize(.small)
                        Text(scanned == 0 ? "Ищу сообщение…" : "Проверено сообщений · \(scanned)").font(.gram(13))
                        Spacer()
                        Button("Отмена") { destination = nil }
                    }.padding(.horizontal, 14).frame(minHeight: 44).background(.ultraThinMaterial)
                }
                if let pin = messages.last(where: { $0.pinned == true }), !searching {
                    Button { withAnimation(motion.travel) { proxy.scrollTo(pin.id, anchor: .center) } } label: {
                        HStack(spacing: 10) {
                            Image(systemName: "pin.fill")
                            VStack(alignment: .leading, spacing: 3) {
                                Text("Закреплённое сообщение").font(.gram(12, .bold))
                                Text(pin.summary).font(.gram(14)).lineLimit(1)
                            }
                            Spacer()
                        }.padding(.horizontal, 16).padding(.vertical, 8).background(.ultraThinMaterial)
                    }.buttonStyle(.plain)
                }
                ScrollView {
                    LazyVStack(spacing: 5) {
                        if olderAvailable {
                            Button { Task { await more(proxy) } } label: {
                                if loadingOlder { ProgressView() } else { Text("Предыдущие сообщения") }
                            }.disabled(loadingOlder || destination != nil).font(.gram(14, .semibold)).padding(10).glassCapsule()
                        }
                        ForEach(messages) { message in
                            MessageView(message: message, peerName: chat.isChannel ? chat.displayTitle : chat.other?.name, design: currentDesign, photoZoom: photoZoom, isGroup: chat.isGroup == true && !chat.isChannel, isChannel: chat.isChannel, allowsReactions: chat.allowsReactions,
                                quotePhoto: message.replyTo.flatMap { photoPaths[$0.id] },
                                react: { emoji in Task { await react(message, emoji) } },
                                claim: { Task { await claim(message) } },
                                open: openAttachment,
                                vote: { index in Task { await vote(message, index) } },
                                quote: locate)
                                .background((hit == message.id) ? Color.yellow.opacity(0.24) : Color.clear, in: RoundedRectangle(cornerRadius: 18))
                                .modifier(ReplyDrag(enabled: chat.writable && message.service != true && !sending && !searching) {
                                    startReply(message)
                                })
                                .transition(motion.message(outgoing: message.isMine == true))
                                .id(message.id).contextMenu { menu(for: message) }
                        }
                        Color.clear.frame(height: 8).id("bottom")
                            .onAppear { tailVisible = true; pending = false }
                            .onDisappear { tailVisible = false }
                    }.padding(.horizontal, 10).padding(.top, 8)
                }
                .scrollDismissesKeyboard(.interactively)
                .defaultScrollAnchor(.bottom)
                .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardDidShowNotification)) { _ in
                    if typing && !searching && editing == nil && replyTo == nil {
                        proxy.scrollTo("bottom", anchor: .bottom)
                    }
                }
                .task(id: showingInfo ? nil : destination) {
                    if !showingInfo, let destination { await resolve(destination) }
                }
                .task(id: jumpTo) {
                    guard let id = jumpTo else { return }
                    await Task.yield()
                    guard !Task.isCancelled, jumpTo == id else { return }
                    withAnimation(motion.travel) { proxy.scrollTo(id, anchor: .center) }
                    highlighted = id
                    jumpTo = nil
                }
                .task(id: highlighted) {
                    guard highlighted != nil else { return }
                    try? await Task.sleep(for: .seconds(2))
                    if !Task.isCancelled { withAnimation(motion.feedback) { highlighted = nil } }
                }
                .onChange(of: messages.last?.id) { old, id in
                    guard id != nil && !searching && destination == nil && jumpTo == nil else { return }
                    if tailVisible || old == nil || messages.last?.isMine == true {
                        withAnimation(old == nil ? nil : motion.travel) { proxy.scrollTo("bottom", anchor: .bottom) }
                    }
                    else { pending = true }
                }
                .overlay(alignment: .bottomTrailing) {
                    if (pending || (!tailVisible && messages.count > ConversationHistory.pageSize)) && !searching {
                        GlassIconButton(systemName: "arrow.down", label: "К новым сообщениям") {
                            withAnimation(motion.travel) { proxy.scrollTo("bottom", anchor: .bottom) }
                        }.padding(12)
                    }
                }
            }
        }
    }

    private func openAttachment(_ file: ChatDetails.Attachment) {
        typing = false
        if file.kind == "image" {
            photos = PhotoAlbum.messages(messages, selected: file.messageId, title: chat.displayTitle)
        } else {
            opened = file
        }
    }

    private func finishGallery() {
        guard let action = galleryCommand else { return }
        galleryCommand = nil
        switch action {
        case .forward(let id):
            forwarding = messages.first { $0.id == id && $0.isTransferable }
        case .remove(let id):
            deleting = messages.first { $0.id == id }
        case .jump(let id):
            locate(id)
        }
    }

    private func locate(_ id: String) {
        typing = false
        searching = false
        highlighted = nil
        scanned = 0
        destination = id
    }

    /// Keep a continuous history between the current view and the requested
    /// message. The in-flight pages stay off screen until the target is found.
    private func resolve(_ id: String) async {
        defer { if !Task.isCancelled && destination == id { destination = nil } }
        if messages.isEmpty { await load() }
        guard !Task.isCancelled && destination == id else { return }
        if messages.contains(where: { $0.id == id }) { jumpTo = id; return }
        guard let cursor = messages.first?.id, olderAvailable else {
            if problem == nil { receipt = "Сообщение больше недоступно" }
            return
        }
        var lookup = ConversationHistory.Lookup(target: id, before: cursor)
        do {
            while lookup.hasOlder && !lookup.found {
                try Task.checkCancellation()
                let page = try await API.shared.get(path + "/messages?before=\(lookup.cursor)&mark_read=false", as: [Message].self)
                guard !Task.isCancelled, destination == id else { return }
                lookup.receive(page)
                scanned = lookup.count
            }
            guard lookup.found else { receipt = "Сообщение больше недоступно"; return }
            revision += 1
            olderAvailable = lookup.hasOlder
            messages = lookup.applying(to: messages)
            jumpTo = id
        } catch { if !Task.isCancelled { problem = error.localizedDescription } }
    }

    private func searchBar(_ proxy: ScrollViewProxy) -> some View {
        let ids = found
        return VStack(spacing: 6) {
            HStack {
                SearchField(text: $query, prompt: "Поиск в переписке")
                if !query.isEmpty {
                    Text(ids.isEmpty ? "0" : "\(match+1)/\(ids.count)").font(.gram(12)).fixedSize()
                    Button { match = (match+1) % max(1, ids.count) } label: { Image(systemName: "chevron.up") }.disabled(ids.isEmpty)
                    Button { match = (match+ids.count-1) % max(1, ids.count) } label: { Image(systemName: "chevron.down") }.disabled(ids.isEmpty)
                }
            }
            if olderAvailable {
                Button("Искать в более ранних сообщениях") { Task { await more(proxy) } }
                    .font(.gram(13, .semibold)).disabled(loadingOlder)
            }
        }
        .padding(.horizontal, 12).padding(.vertical, 8).background(.ultraThinMaterial)
        .onChange(of: query) { _, _ in match = 0 }
        .onChange(of: ids.indices.contains(match) ? ids[match] : nil) { _, id in
            if let id { proxy.scrollTo(id, anchor: .center) }
        }
    }

    private var title: some View {
        VStack(spacing: 0) {
            if let peer = chat.other, chat.isGroup != true, chat.kind != "saved" {
                NameLine(user: peer, size: 15, weight: .semibold)
            } else {
                Text(chat.displayTitle).font(.gram(15, .semibold)).lineLimit(1)
            }
            Text(subtitle).font(.gram(12)).foregroundStyle(chat.other?.isOnline == true && chat.isGroup != true ? Theme.online : Theme.muted)
        }.padding(.horizontal, 14).padding(.vertical, 5).glassCapsule()
    }

    private var subtitle: String {
        if chat.kind == "saved" { return "заметки для себя" }
        if chat.isChannel { return "\(chat.membersCount ?? 0) подписч." }
        if chat.isGroup == true { return "\(chat.membersCount ?? 0) участн." }
        return chat.other?.isOnline == true ? "в сети" : "был(а) недавно"
    }

    private func startReply(_ message: Message) {
        guard !sending && chat.writable && message.service != true else { return }
        cancelEdit()
        replyTo = message
        typing = true
    }

    @ViewBuilder private func menu(for message: Message) -> some View {
        if chat.allowsReactions && message.service != true {
            Menu {
                ForEach(Self.quickReactions, id: \.self) { emoji in
                    Button(emoji) { Task { await react(message, emoji) } }
                }
            } label: { Label("Реакция", systemImage: "face.smiling") }
        }
        if chat.writable && message.service != true {
            Button { startReply(message) } label: { Label("Ответить", systemImage: "arrowshape.turn.up.left") }
            if message.editable {
                Button {
                    if editing == nil { originalDraft = draft }
                    replyTo = nil
                    editing = message
                    draft = message.content ?? ""
                    typing = true
                } label: { Label("Изменить", systemImage: "pencil") }
            }
            Button { Task { await pin(message) } } label: {
                Label(message.pinned == true ? "Открепить" : "Закрепить", systemImage: message.pinned == true ? "pin.slash" : "pin")
            }
        }
        if message.isTransferable {
            Button { forwarding = message } label: { Label("Переслать", systemImage: "arrowshape.turn.up.right") }
        }
        if let text = message.content, !text.isEmpty {
            Button { UIPasteboard.general.string = text } label: { Label("Копировать", systemImage: "doc.on.doc") }
        }
        Button(role: .destructive) { deleting = message } label: { Label("Удалить", systemImage: "trash") }
    }

    private var composer: some View {
        VStack(spacing: 6) {
            if let problem {
                Text(problem).font(.footnote).foregroundStyle(Theme.unread)
                    .padding(.horizontal, 12).padding(.vertical, 6).glassCapsule()
                    .onTapGesture { self.problem = nil }
            }
            if let receipt {
                Text(receipt).font(.gram(13, .semibold)).padding(8).glassCapsule()
                    .task(id: receipt) {
                        try? await Task.sleep(for: .seconds(3))
                        if !Task.isCancelled { self.receipt = nil }
                    }
            }
            if let context = editing ?? replyTo {
                HStack(spacing: 10) {
                    Image(systemName: editing == nil ? "arrowshape.turn.up.left" : "pencil")
                    if let image = context.mediaUrl, context.mediaKind == nil || context.mediaKind == "image" {
                        SharedPhotoTile(path: image).frame(width: 32, height: 32)
                            .clipShape(RoundedRectangle(cornerRadius: 6))
                    }
                    VStack(alignment: .leading, spacing: 1) {
                        Text(editing == nil ? context.sender?.name ?? "Ответ" : "Изменение сообщения")
                            .font(.gram(13, .semibold)).foregroundStyle(Theme.accent)
                        Text(context.summary).font(.gram(13)).lineLimit(1).foregroundStyle(Theme.muted)
                            .accessibilityIdentifier("chat.reply.preview")
                    }
                    Spacer()
                    Button { cancelEdit(); replyTo = nil } label: { Image(systemName: "xmark").font(.gram(13, .bold)).frame(width: 34, height: 40) }
                        .buttonStyle(.plain).accessibilityLabel("Отменить")
                }.padding(.horizontal, 12).glass(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .transition(motion.inset)
            }
            if sendAs == "self" && editing == nil {
                Button { personalSignature = false } label: {
                    HStack(spacing: 7) {
                        Image(systemName: "person.fill")
                        Text("Следующее сообщение от @\(account.me?.username ?? "меня")").lineLimit(1)
                        Image(systemName: "xmark.circle.fill")
                    }.font(.gram(13, .semibold)).padding(.horizontal, 12).frame(height: 32).glassCapsule()
                }.buttonStyle(.plain).disabled(sending).accessibilityIdentifier("channel.personal")
            }
            if chat.writable { input }
            else if chat.isChannel {
                Button { Task { await toggleSound() } } label: {
                    Label(chat.muted == true ? "Включить уведомления" : "Выключить уведомления",
                          systemImage: chat.muted == true ? "bell" : "bell.slash")
                        .font(.gram(15, .semibold)).frame(maxWidth: .infinity, minHeight: 46).glassCapsule()
                }.disabled(changingSound).accessibilityIdentifier("channel.mute")
            } else { Text("Отправка сообщений недоступна").foregroundStyle(Theme.muted).padding(10) }
        }
        .padding(.horizontal, 10).padding(.top, 4).padding(.bottom, typing ? 4 : 6)
        .animation(motion.layout, value: replyTo?.id)
        .animation(motion.layout, value: editing?.id)
        .animation(motion.feedback, value: receipt)
    }

    private var signaturePicker: some View {
        let personal = sendAs == "self"
        let name = personal ? account.me?.name ?? "Мой профиль" : chat.displayTitle
        return Menu {
            Button { personalSignature = false } label: {
                Label(chat.displayTitle, systemImage: personal ? "megaphone" : "checkmark")
            }.accessibilityIdentifier("channel.asChannel")
            Button { personalSignature = true } label: {
                Label("От своего имени", systemImage: personal ? "checkmark" : "person")
            }.accessibilityIdentifier("channel.asSelf")
        } label: {
            AvatarView(url: personal ? account.me?.avatarUrl : chat.avatar, name: name, size: 31)
                .overlay(alignment: .bottomTrailing) {
                    Image(systemName: personal ? "person.fill" : "megaphone.fill")
                        .font(.system(size: 9, weight: .semibold)).foregroundStyle(.white)
                        .frame(width: 16, height: 16).background(Theme.accent, in: Circle())
                }.frame(width: 38, height: 44).contentShape(Rectangle())
        }
        .accessibilityLabel(personal ? "От своего имени" : "От имени канала")
        .accessibilityValue(name)
        .accessibilityIdentifier("channel.signature")
        .disabled(sending)
    }

    private var input: some View {
        HStack(alignment: .bottom, spacing: 8) {
            if editing == nil {
                if chat.isChannel && chat.isOwner == true { signaturePicker }
                Menu {
                    Button { addingPhoto = true } label: { Label("Фото", systemImage: "photo") }
                    Button { addingDocument = true } label: { Label("Файл", systemImage: "doc") }
                    Button { makingPoll = true } label: { Label("Опрос или список", systemImage: "chart.bar") }
                    Button { makingVoice = true } label: { Label("Голосовое сообщение", systemImage: "mic.fill") }
                } label: {
                    Image(systemName: "paperclip").font(.gram(17, .semibold)).foregroundStyle(.white)
                        .frame(width: 44, height: 44).glassCircle()
                }.disabled(sending).accessibilityLabel("Прикрепить")
            }
            TextField(chat.isChannel ? "Публикация" : "Сообщение", text: $draft, axis: .vertical)
                .focused($typing).lineLimit(1...5)
                .accessibilityIdentifier("chat.composer")
                .padding(.horizontal, 16).padding(.vertical, 11)
                .glass(RoundedRectangle(cornerRadius: 22, style: .continuous))
            let empty = draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            let voice = empty && editing == nil
            Button {
                if voice { makingVoice = true }
                else { Task { await send() } }
            } label: {
                Group {
                    if sending { ProgressView().tint(.white) }
                    else {
                        Image(systemName: voice ? "mic" : editing != nil ? "checkmark" : "arrow.up").font(.gram(18, .bold))
                            .contentTransition(motion.reduced ? .opacity : .symbolEffect(.replace))
                    }
                }
                .frame(width: 44, height: 44)
                .background(empty ? Color.clear : Theme.accent, in: Circle()).glassCircle()
                .animation(motion.feedback, value: empty)
                .animation(motion.feedback, value: sending)
            }
            .accessibilityIdentifier("chat.send")
            .buttonStyle(GramPress()).disabled(sending || (empty && editing != nil))
            .accessibilityLabel(voice ? "Записать голосовое" : editing == nil ? "Отправить" : "Сохранить изменения")
        }
    }

    private func cancelEdit() {
        guard editing != nil else { return }
        editing = nil
        draft = originalDraft
        originalDraft = ""
    }

    private func upsert(_ item: Message, append: Bool = false) {
        revision += 1
        withAnimation(append ? motion.layout : motion.feedback) {
            ConversationHistory.update(item, in: &messages, append: append)
        }
    }

    private func poll() async {
        while !Task.isCancelled {
            if !showingInfo && phase == .active {
                await load()
                if chat.isChannel && !Demo.enabled && !Task.isCancelled && Date() >= nextRoleCheck {
                    nextRoleCheck = Date().addingTimeInterval(30)
                    do {
                        let current: Chat = try await API.shared.get(path + "/summary")
                        guard !Task.isCancelled, !showingInfo else { continue }
                        chat = current
                        if current.isOwner != true { personalSignature = false }
                        if !current.writable {
                            typing = false
                            replyTo = nil
                            cancelEdit()
                        }
                    } catch let failure as API.Failure where failure.status == 403 || failure.status == 404 {
                        guard !Task.isCancelled, !showingInfo else { continue }
                        messages = []
                        NotificationCenter.default.post(name: .gramChannelClosed, object: chat.id)
                        return
                    } catch { nextRoleCheck = Date().addingTimeInterval(10) }
                }
            }
            try? await Task.sleep(for: .seconds(3))
        }
    }

    private func load() async {
        let version = revision
        do {
            let fresh = try await API.shared.get(path + "/messages", as: [Message].self)
            guard !Task.isCancelled, version == revision else { return }
            if messages.count <= ConversationHistory.pageSize { olderAvailable = fresh.count == ConversationHistory.pageSize }
            let merged = ConversationHistory.merge(messages, tail: fresh)
            if merged != messages {
                let freshTail = !messages.isEmpty && merged.last?.id != messages.last?.id && tailVisible && !searching
                withAnimation(freshTail ? motion.layout : nil) { messages = merged }
            }
        } catch { if !Task.isCancelled && messages.isEmpty { problem = error.localizedDescription } }
    }

    private func more(_ proxy: ScrollViewProxy) async {
        guard !loadingOlder, destination == nil, let id = messages.first?.id else { return }
        loadingOlder = true
        defer { loadingOlder = false }
        do {
            let older = try await API.shared.get(path + "/messages?before=\(id)&mark_read=false", as: [Message].self)
            guard !Task.isCancelled, destination == nil, messages.first?.id == id else { return }
            olderAvailable = older.count == ConversationHistory.pageSize && older.first?.id != id
            revision += 1
            messages = ConversationHistory.prepend(older, to: messages)
            if !searching { proxy.scrollTo(id, anchor: .top) }
        } catch { problem = error.localizedDescription }
    }

    private func send() async {
        let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty && !sending && chat.writable else { return }
        sending = true
        defer { sending = false }
        do {
            if let editing {
                let fresh = try await API.shared.patch(path + "/messages/\(editing.id)", MessageCorrection(content: text), as: Message.self)
                upsert(fresh)
                cancelEdit()
            } else {
                if retryText != text || retryReply != replyTo?.id || retrySignature != sendAs {
                    retrySignature = sendAs
                    sendKey = UUID()
                    retryText = text
                    retryReply = replyTo?.id
                }
                let payload = ReplyMessageInput(content: text, replyToId: replyTo?.id, clientMessageId: sendKey.uuidString, sendAs: sendAs)
                let fresh = try await API.shared.post(path + "/messages", payload, as: Message.self)
                retryText = nil
                personalSignature = false
                if draft.trimmingCharacters(in: .whitespacesAndNewlines) == text { draft = "" }
                if replyTo?.id == payload.replyToId { replyTo = nil }
                upsert(fresh, append: true)
            }
            problem = nil
        } catch { problem = error.localizedDescription }
    }

    private func sendPhoto(_ item: PhotosPickerItem) async {
        guard !sending && chat.writable else { return }
        sending = true
        defer { sending = false; photo = nil }
        do {
            guard let raw = try await item.loadTransferable(type: Data.self),
                  let data = UIImage(data: raw)?.jpegData(compressionQuality: 0.86) else {
                throw API.Failure(status: 0, message: "Не удалось открыть фото")
            }
            try await upload(data, name: "photo.jpg", mime: "image/jpeg")
        } catch { problem = error.localizedDescription }
    }

    private func sendDocument(_ url: URL) async {
        guard !sending && chat.writable else { return }
        sending = true
        defer { sending = false }
        let granted = url.startAccessingSecurityScopedResource()
        defer { if granted { url.stopAccessingSecurityScopedResource() } }
        do {
            let limit = (UTType(filenameExtension: url.pathExtension)?.conforms(to: .movie) == true ? 64 : 24)
                * (account.me?.isPremium == true ? 4 : 1)
            let data = try await Task.detached {
                let maxBytes = limit * 1024 * 1024
                let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
                guard size <= maxBytes else {
                    throw API.Failure(status: 413, message: "Размер вложения превышает \(limit) МБ")
                }
                let data = try Data(contentsOf: url, options: .mappedIfSafe)
                guard data.count <= maxBytes else {
                    throw API.Failure(status: 413, message: "Размер вложения превышает \(limit) МБ")
                }
                return data
            }.value
            let name = url.lastPathComponent.components(separatedBy: .newlines).joined().replacingOccurrences(of: "\"", with: "_")
            let mime = UTType(filenameExtension: url.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
            try await upload(data, name: name, mime: mime)
        } catch { problem = error.localizedDescription }
    }

    private func upload(_ data: Data, name: String, mime: String) async throws {
        var fields = ["caption": draft.trimmingCharacters(in: .whitespacesAndNewlines), "client_message_id": UUID().uuidString]
        if let sendAs { fields["send_as"] = sendAs }
        if let reply = replyTo?.id { fields["reply_to_id"] = reply }
        let sent = try await API.shared.upload(path + "/messages/media", file: data, name: name, mime: mime, fields: fields, as: Message.self)
        personalSignature = false
        if draft.trimmingCharacters(in: .whitespacesAndNewlines) == fields["caption"] { draft = "" }
        if replyTo?.id == fields["reply_to_id"] { replyTo = nil }
        problem = nil
        upsert(sent, append: true)
    }

    private func vote(_ item: Message, _ index: Int) async {
        guard let poll = item.poll, changing.insert(item.id).inserted else { return }
        defer { changing.remove(item.id) }
        do {
            let input = ChatVote(options: poll.selection(toggling: index))
            let result = try await API.shared.post(path + "/messages/\(item.id)/vote", input, as: ConversationPoll.self)
            if var current = messages.first(where: { $0.id == item.id }) {
                current.poll = result
                upsert(current)
            }
        } catch { problem = error.localizedDescription }
    }

    private func pin(_ item: Message) async {
        guard changing.insert(item.id).inserted else { return }
        defer { changing.remove(item.id) }
        do {
            let result = try await API.shared.post(path + "/messages/\(item.id)/pin", as: Message.self)
            upsert(result)
            receipt = result.pinned == true ? "Сообщение закреплено" : "Сообщение откреплено"
        } catch { problem = error.localizedDescription }
    }

    private func toggleSound() async {
        guard !changingSound else { return }
        changingSound = true
        defer { changingSound = false }
        do { chat = try await API.shared.patch(path + "/state", ChatStateInput(muted: chat.muted != true)) }
        catch { problem = error.localizedDescription }
    }

    private func react(_ message: Message, _ emoji: String) async {
        do {
            let fresh = try await API.shared.post("/api/chats/\(chat.id)/messages/\(message.id)/reactions", ReactionInput(emoji: emoji), as: Message.self)
            upsert(fresh)
        } catch { problem = error.localizedDescription }
    }

    private func claim(_ message: Message) async {
        do {
            let fresh = try await API.shared.post("/api/chats/\(chat.id)/messages/\(message.id)/claim-gift", as: Message.self)
            upsert(fresh)
        } catch { problem = error.localizedDescription }
    }

    private func remove(_ message: Message, scope: String) async {
        do {
            try await API.shared.delete("/api/chats/\(chat.id)/messages/\(message.id)?scope=\(scope)")
            revision += 1
            if replyTo?.id == message.id { replyTo = nil }
            if editing?.id == message.id { cancelEdit() }
            messages.removeAll { $0.id == message.id }
        } catch { problem = error.localizedDescription }
    }
}

struct MessageView: View {
    @State private var showingGift = false
    @State private var showingOffer = false
    @Environment(\.gramMotion) private var motion
    let message: Message
    let peerName: String?
    var design = ChatDesign()
    var photoZoom: Namespace.ID?
    var isGroup = false
    var isChannel = false
    var allowsReactions = true
    var quotePhoto: String?
    var react: (String) -> Void = { _ in }
    var claim: () -> Void = {}
    var open: (ChatDetails.Attachment) -> Void = { _ in }
    var vote: (Int) -> Void = { _ in }
    var quote: (String) -> Void = { _ in }

    var body: some View {
        let mine = message.isMine == true
        Group {
            if let gift = message.gift {
                VStack(spacing: 8) {
                    Button { showingGift = true } label: {
                        GiftCard(gift: gift, fromName: message.sender?.name ?? peerName, mine: mine, time: DateText.time(message.createdAt))
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("chat.gift." + message.id)
                    .sheet(isPresented: $showingGift) { GiftSheet(gift: gift) }
                    if let offer = message.giftOffer {
                        Button { showingOffer = true } label: {
                            Label("Предложение \(offer.amountStars) ★ · \(offer.statusLabel)", systemImage: "tag")
                                .font(.gram(14, .semibold)).padding(.horizontal, 14).frame(minHeight: 44)
                                .glassCapsule()
                        }
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("chat.offer." + message.id)
                        .sheet(isPresented: $showingOffer) {
                            GiftOffersView(outgoing: mine, focused: offer.id)
                        }
                    }
                    if message.giftClaimable == true {
                        Button(action: claim) {
                            Text("Забрать подарок").font(.gram(15, .semibold))
                                .padding(.horizontal, 20).frame(height: 40)
                                .background(Theme.accent, in: Capsule())
                        }
                        .buttonStyle(.plain)
                    } else if let winner = message.giftClaimedBy {
                        Text("Забрал(а) \(winner.name)").font(.gram(13, .semibold))
                            .padding(.horizontal, 10).padding(.vertical, 4).glassCapsule()
                    }
                    reactionsRow(mine: mine)
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 6)
            } else if let premium = message.premiumGift {
                Label("GRAM Premium · \(premium.days) дн.", systemImage: "star.fill")
                    .font(.gram(16, .bold)).padding(16).glassCapsule().frame(maxWidth: .infinity)
            } else if message.service == true {
                Text(message.content ?? "")
                    .font(.gram(13, .semibold))
                    .padding(.horizontal, 10).padding(.vertical, 4)
                    .glassCapsule()
                    .frame(maxWidth: .infinity)
            } else {
                HStack {
                    if mine { Spacer(minLength: 60) }
                    VStack(alignment: mine ? .trailing : .leading, spacing: 3) {
                        bubble(mine: mine)
                        reactionsRow(mine: mine)
                    }
                    if !mine { Spacer(minLength: 60) }
                }
            }
        }
    }

    @ViewBuilder
    private func bubble(mine: Bool) -> some View {
        let shape = RoundedRectangle(cornerRadius: design.radius, style: .continuous)
        let fill = mine ? AnyShapeStyle(design.outgoing.fill) : AnyShapeStyle(Color(hex: 0x26262e))
        if let media = message.mediaUrl, let url = API.shared.media(media),
           message.mediaKind == nil || message.mediaKind == "image" {
            let caption = message.content ?? ""
            let header = isChannel || (isGroup && !mine && message.sender != nil) || message.forwardedFrom != nil || message.replyTo != nil
            ChatPhotoBubble(url: url, hasText: header || !caption.isEmpty) { thumbnail in
                VStack(alignment: .leading, spacing: 0) {
                    if header {
                        VStack(alignment: .leading, spacing: 4) { messageHeader(mine) }
                            .padding(.horizontal, 10).padding(.vertical, 6)
                    }
                    Button {
                        open(.init(kind: "image", url: media, messageId: message.id, name: nil, size: nil))
                    } label: {
                        thumbnail
                            .gramPhotoSource(message.id, in: photoZoom)
                            .overlay(alignment: .bottomTrailing) {
                                if caption.isEmpty {
                                    stamp(mine).padding(.horizontal, 7).padding(.vertical, 3)
                                        .background(.black.opacity(0.52), in: Capsule()).padding(6)
                                }
                            }
                    }.buttonStyle(.plain)
                    .accessibilityIdentifier("chat.media." + message.id)
                    if !caption.isEmpty {
                        messageText(caption, mine: mine)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.horizontal, 10).padding(.vertical, 7)
                            .accessibilityElement(children: .combine)
                            .accessibilityIdentifier("chat.caption." + message.id)
                    }
                }
            }
            .background(fill).clipShape(shape)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityElement(children: .contain)
        } else {
            regularBubble(mine: mine)
                .padding(.horizontal, 11).padding(.vertical, 7)
                .background(fill, in: shape)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityElement(children: .contain)
        }
    }

    @ViewBuilder
    private func messageHeader(_ mine: Bool) -> some View {
        if isChannel {
            let channel = message.senderKind != "user"
            let author = channel ? peerName ?? message.sender?.name ?? "Канал" : message.sender?.name ?? "Автор"
            HStack(spacing: 5) {
                Image(systemName: channel ? "megaphone.fill" : "person.fill").font(.system(size: 10))
                Text(author).lineLimit(1)
            }
            .font(.gram(13, .semibold))
            .foregroundStyle(mine ? Color.white : Color(hex: 0xa2b9ff))
            .accessibilityElement(children: .combine)
            .accessibilityLabel(channel ? "Канал \(author)" : "Автор \(author)")
            .accessibilityIdentifier("channel.author." + message.id)
        } else if isGroup && !mine, let sender = message.sender {
            Text(sender.name).font(.gram(13, .semibold)).foregroundStyle(Theme.palette(for: sender.name).1)
        }
        if let from = message.forwardedFrom {
            Text("Переслано от \(from.name)").font(.gram(12, .semibold)).foregroundStyle(.white.opacity(0.75))
        }
        if let quote = message.replyTo {
            HStack(spacing: 6) {
                Rectangle().fill(mine ? Color.white : Theme.accent).frame(width: 2.5)
                if let quotePhoto {
                    SharedPhotoTile(path: quotePhoto).frame(width: 32, height: 32)
                        .clipShape(RoundedRectangle(cornerRadius: 5))
                }
                VStack(alignment: .leading, spacing: 0) {
                    Text(quote.senderName ?? "").font(.gram(13, .semibold))
                        .foregroundStyle(mine ? Color.white : Theme.accent)
                    Text(quote.content.flatMap { $0.isEmpty ? nil : $0 } ?? (quotePhoto == nil ? "Сообщение" : "Фотография"))
                        .font(.gram(13)).lineLimit(1).foregroundStyle(.white.opacity(0.75))
                }
            }
            .padding(.vertical, 3).padding(.trailing, 8)
            .contentShape(Rectangle()).onTapGesture { self.quote(quote.id) }
            .background((mine ? Color.white : Theme.accent).opacity(0.14), in: RoundedRectangle(cornerRadius: 6))
        }
    }

    private func regularBubble(mine: Bool) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            messageHeader(mine)
            if let poll = message.poll { ConversationBallot(poll: poll, vote: vote) }
            if let media = message.mediaUrl, let url = API.shared.media(media) {
                if message.mediaKind == "voice" {
                    VoicePlayback(url: url, milliseconds: message.voiceDurationMs ?? 0, peaks: message.voicePeaks ?? [])
                } else {
                    Button {
                        open(.init(kind: message.mediaKind ?? "image", url: media, messageId: message.id, name: nil, size: nil))
                    } label: { Label(mediaLabel, systemImage: "play.circle.fill").font(.gram(15, .semibold)) }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("chat.media." + message.id)
                }
            }
            if let url = message.fileUrl {
                Button {
                    open(.init(kind: "file", url: url, messageId: message.id, name: message.fileName, size: message.fileSize))
                } label: { Label(message.fileName ?? "Документ", systemImage: "doc.fill").font(.gram(15, .semibold)).lineLimit(2) }
                .buttonStyle(.plain)
            }
            if let dice = message.diceValue {
                Image(systemName: "die.face.\(min(max(dice, 1), 6)).fill").font(.gram(44))
            }
            if message.poll == nil, let text = message.content, !text.isEmpty {
                messageText(text, mine: mine)
            } else {
                stamp(mine)
            }
        }
    }

    private func messageText(_ text: String, mine: Bool) -> some View {
        let rich = GramText(text)
        let tint = mine ? Color.white : Color(hex: 0x9cbcff)
        let value = rich.attributed(tint: tint)
        return Group {
            if let card = rich.card {
                VStack(alignment: .leading, spacing: 6) {
                    Text(value).font(design.textFont).fixedSize(horizontal: false, vertical: true)
                    GramLinkCard(link: card, mine: mine)
                    stamp(mine).frame(maxWidth: .infinity, alignment: .trailing)
                }.frame(maxWidth: 276)
            } else {
                ViewThatFits(in: .horizontal) {
                    if !text.contains(where: { $0.isNewline }) {
                        HStack(alignment: .lastTextBaseline, spacing: 7) {
                            Text(value).font(design.textFont).lineLimit(1).fixedSize()
                            stamp(mine)
                        }
                    }
                    VStack(alignment: .trailing, spacing: 2) {
                        Text(value).font(design.textFont).fixedSize(horizontal: false, vertical: true)
                        stamp(mine)
                    }
                }
            }
        }.tint(tint)
    }

    private func stamp(_ mine: Bool) -> some View {
        HStack(spacing: 2) {
            if message.pinned == true { Image(systemName: "pin.fill") }
            if message.editedAt != nil { Text("ред.") }
            Text(DateText.time(message.createdAt))
            if mine {
                Image(systemName: message.read == true ? "checkmark.circle.fill" : "checkmark").font(.gram(10, .bold))
            }
        }
        .font(.gram(11)).foregroundStyle(.white.opacity(0.72)).fixedSize()
    }

    private var mediaLabel: String {
        switch message.mediaKind {
        case "voice": "Голосовое сообщение"
        case "round": "Видеосообщение"
        default: "Видео"
        }
    }

    @ViewBuilder
    private func reactionsRow(mine: Bool) -> some View {
        if allowsReactions, let reactions = message.reactions, !reactions.isEmpty {
            HStack(spacing: 4) {
                ForEach(reactions, id: \.emoji) { reaction in
                    Button { react(reaction.emoji) } label: {
                        HStack(spacing: 4) {
                            Text(reaction.emoji)
                            Text(String(reaction.count)).monospacedDigit()
                                .contentTransition(motion.reduced ? .opacity : .numericText(value: Double(reaction.count)))
                        }.font(.gram(13, .semibold))
                            .padding(.horizontal, 8).frame(height: 26)
                            .background(reaction.mine == true ? Theme.accent : Color.white.opacity(0.14), in: Capsule())
                    }
                    .buttonStyle(GramPress()).transition(motion.pop)
                }
            }.transition(motion.pop)
        }
    }
}
