import SwiftUI
import PhotosUI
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
    @Binding var path: NavigationPath
    var archived = false
    @EnvironmentObject private var session: Session
    @State private var chats: [Chat] = []
    @State private var query = ""
    @State private var filter: ChatFilter = .all
    @State private var problem: String?
    @State private var loaded = false
    @State private var composing = false
    @State private var deleting: Chat?

    private var mine: [Chat] { chats.filter { ($0.archived == true) == archived } }
    private var archivedCount: Int { chats.filter { $0.archived == true }.count }

    private var visible: [Chat] {
        mine.filter { filter.matches($0) }
            .filter { query.isEmpty || $0.displayTitle.localizedCaseInsensitiveContains(query) || ($0.lastMessage ?? "").localizedCaseInsensitiveContains(query) }
    }

    var body: some View {
        List {
            SearchField(text: $query).plainRow()
            if !archived {
                chips.plainRow()
            }
            if let problem { Text(problem).foregroundStyle(Theme.unread).listRowBackground(Color.clear) }
            if !archived && archivedCount > 0 && query.isEmpty && filter == .all {
                NavigationLink(value: ChatsRoute.archive) {
                    HStack(spacing: 12) {
                        Image(systemName: "archivebox.fill").font(.system(size: 22)).foregroundStyle(.white)
                            .frame(width: 54, height: 54).background(Theme.tile, in: Circle())
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Архив").font(.system(size: 16, weight: .semibold))
                            Text("\(archivedCount) чат(ов)").font(.system(size: 15)).foregroundStyle(Theme.muted)
                        }
                    }
                }
                .listRowBackground(Theme.canvas)
            }
            if loaded && visible.isEmpty && problem == nil {
                Text(archived ? "В архиве пусто." : query.isEmpty ? "Здесь будут ваши переписки. Нажмите карандаш, чтобы начать чат." : "Ничего не найдено.")
                    .foregroundStyle(Theme.muted).listRowBackground(Color.clear)
            }
            ForEach(visible) { chat in
                NavigationLink(value: chat) { ChatRow(chat: chat) }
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
        .toolbar {
            if !archived {
                ToolbarItem(placement: .topBarTrailing) {
                    GlassIconButton(systemName: "square.and.pencil", label: "Новый чат") { composing = true }
                }
            }
        }
        .modifier(ChatDestinations(enabled: !archived, path: $path))
        .sheet(isPresented: $composing) {
            NewChatView { chat in
                composing = false
                path.append(chat)
            }
            .environmentObject(session)
        }
        .confirmationDialog("Удалить чат?", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }), titleVisibility: .visible) {
            Button("Удалить", role: .destructive) {
                if let chat = deleting { Task { await remove(chat) } }
            }
        } message: {
            Text("Переписка исчезнет из вашего списка.")
        }
        .refreshable { await load() }
        .task { await poll() }
    }

    private var chips: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 6) {
                ForEach(ChatFilter.allCases) { item in
                    Button { withAnimation(.snappy) { filter = item } } label: {
                        Text(item.title).font(.system(size: 14, weight: .semibold))
                            .padding(.horizontal, 14).frame(height: 32)
                            .foregroundStyle(filter == item ? .white : Theme.muted)
                            .background(filter == item ? Theme.accent : Theme.surface, in: Capsule())
                    }
                    .buttonStyle(.plain)
                }
            }
        }
        .scrollIndicators(.hidden)
    }

    @ViewBuilder
    private func menu(for chat: Chat) -> some View {
        if !archived {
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
            Label("Удалить", systemImage: "trash")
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
                    if chat.kind == "secret" || chat.isSecret == true {
                        Image(systemName: "lock.fill").font(.system(size: 12)).foregroundStyle(Theme.online)
                    }
                    Text(chat.displayTitle).font(.system(size: 16, weight: .semibold)).lineLimit(1)
                    if chat.other?.verified == true && chat.isGroup != true { VerifiedMark() }
                    if chat.muted == true { Image(systemName: "speaker.slash.fill").font(.system(size: 11)).foregroundStyle(Theme.muted) }
                    Spacer()
                    Text(DateText.short(chat.updatedAt)).font(.system(size: 14)).foregroundStyle(Theme.muted)
                }
                HStack(alignment: .top) {
                    Text(chat.lastMessage ?? "").font(.system(size: 15)).foregroundStyle(Theme.muted).lineLimit(2)
                    Spacer()
                    if let unread = chat.unreadCount, unread > 0 {
                        Text("\(unread)").font(.system(size: 13, weight: .semibold))
                            .padding(.horizontal, 7).frame(minWidth: 22, minHeight: 22)
                            .background(chat.muted == true ? Color.white.opacity(0.22) : Theme.accent, in: Capsule())
                    } else if chat.markedUnread == true {
                        Circle().fill(Theme.accent).frame(width: 12, height: 12).padding(.top, 4)
                    } else if chat.pinned == true {
                        Image(systemName: "pin.fill").font(.system(size: 13)).foregroundStyle(Theme.muted).rotationEffect(.degrees(45))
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
                    Button { Task { await start("/api/chats/saved") } } label: {
                        HStack(spacing: 12) {
                            Image(systemName: "bookmark.fill").font(.system(size: 20)).foregroundStyle(.white)
                                .frame(width: 46, height: 46).background(Theme.accent, in: Circle())
                            Text("Избранное").font(.system(size: 16, weight: .semibold))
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

/// A conversation: messages over the chat background, the glass title and message field.
/// Long press a message to react, reply, copy or delete it, as in Android.
struct ChatView: View {
    let chat: Chat
    @State private var messages: [Message] = []
    @State private var draft = ""
    @State private var problem: String?
    @State private var sending = false
    @State private var replyTo: Message?
    @State private var photo: PhotosPickerItem?
    @FocusState private var typing: Bool

    static let quickReactions = ["❤️", "👍", "🔥", "😂", "😮", "😢", "🎉", "👎"]

    var body: some View {
        ZStack {
            wallpaper.ignoresSafeArea()
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(spacing: 4) {
                        ForEach(messages) { message in
                            MessageView(message: message, peerName: chat.other?.name, isGroup: chat.isGroup == true,
                                        react: { emoji in Task { await react(message, emoji) } },
                                        claim: { Task { await claim(message) } })
                                .id(message.id)
                                .contextMenu { menu(for: message) }
                        }
                        Color.clear.frame(height: 8).id("bottom")
                    }
                    .padding(.horizontal, 10)
                    .padding(.top, 8)
                }
                .scrollDismissesKeyboard(.interactively)
                .defaultScrollAnchor(.bottom)
                .onChange(of: messages.last?.id) { _, _ in withAnimation { proxy.scrollTo("bottom") } }
            }
        }
        .safeAreaInset(edge: .bottom) { composer }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .principal) {
                if let username = chat.other?.username, chat.isGroup != true {
                    NavigationLink(value: username) { title }.buttonStyle(.plain)
                } else {
                    title
                }
            }
            ToolbarItem(placement: .topBarTrailing) {
                AvatarView(url: chat.avatar, name: chat.displayTitle, size: 36)
            }
        }
        .onChange(of: photo) { _, item in
            guard let item else { return }
            Task { await sendPhoto(item) }
        }
        .task { await poll() }
    }

    private var title: some View {
        VStack(spacing: 0) {
            NameLine(user: chat.other.map { user in var copy = user; copy.displayName = chat.displayTitle; return copy },
                     font: .system(size: 15, weight: .semibold))
            Text(subtitle)
                .font(.system(size: 12)).foregroundStyle(chat.other?.isOnline == true && chat.isGroup != true ? Theme.online : Theme.muted)
        }
        .padding(.horizontal, 14).padding(.vertical, 5)
        .glassCapsule()
    }

    private var subtitle: String {
        if chat.kind == "saved" { return "заметки для себя" }
        if chat.isGroup == true { return "\(chat.membersCount ?? 0) участн." }
        return chat.other?.isOnline == true ? "в сети" : "был(а) недавно"
    }

    private var wallpaper: some View {
        ZStack {
            Color(hex: 0x121222)
            RadialGradient(colors: [Color(hex: 0xa984ff).opacity(0.5), .clear], center: UnitPoint(x: 0.15, y: 0.2), startRadius: 0, endRadius: 320)
            RadialGradient(colors: [Theme.accent.opacity(0.45), .clear], center: UnitPoint(x: 0.85, y: 0.35), startRadius: 0, endRadius: 300)
            RadialGradient(colors: [Color(hex: 0x5fd97a).opacity(0.3), .clear], center: UnitPoint(x: 0.4, y: 0.9), startRadius: 0, endRadius: 320)
        }
    }

    @ViewBuilder
    private func menu(for message: Message) -> some View {
        Menu {
            ForEach(Self.quickReactions, id: \.self) { emoji in
                Button(emoji) { Task { await react(message, emoji) } }
            }
        } label: {
            Label("Реакция", systemImage: "face.smiling")
        }
        Button { replyTo = message; typing = true } label: { Label("Ответить", systemImage: "arrowshape.turn.up.left") }
        if let text = message.content, !text.isEmpty {
            Button { UIPasteboard.general.string = text } label: { Label("Копировать", systemImage: "doc.on.doc") }
        }
        Button(role: .destructive) { Task { await remove(message, scope: "me") } } label: {
            Label("Удалить у меня", systemImage: "trash")
        }
        if message.isMine == true {
            Button(role: .destructive) { Task { await remove(message, scope: "all") } } label: {
                Label("Удалить у всех", systemImage: "trash.fill")
            }
        }
    }

    private var composer: some View {
        VStack(spacing: 6) {
            if let problem {
                Text(problem).font(.footnote).foregroundStyle(Theme.unread)
                    .padding(.horizontal, 12).padding(.vertical, 6).glassCapsule()
                    .onTapGesture { self.problem = nil }
            }
            if let replyTo {
                HStack(spacing: 10) {
                    Rectangle().fill(Theme.accent).frame(width: 3)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(replyTo.sender?.name ?? "Ответ").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.accent)
                        Text(replyTo.content ?? "Вложение").font(.system(size: 13)).lineLimit(1).foregroundStyle(Theme.muted)
                    }
                    Spacer()
                    Button { self.replyTo = nil } label: { Image(systemName: "xmark").font(.system(size: 13, weight: .bold)) }
                        .buttonStyle(.plain).accessibilityLabel("Отменить ответ")
                }
                .frame(height: 40)
                .padding(.horizontal, 12)
                .glass(RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
            HStack(alignment: .bottom, spacing: 8) {
                PhotosPicker(selection: $photo, matching: .images) {
                    Image(systemName: "paperclip")
                        .font(.system(size: 17, weight: .semibold))
                        .foregroundStyle(.white)
                        .frame(width: 44, height: 44)
                        .glassCircle()
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Прикрепить фото")
                TextField("Сообщение", text: $draft, axis: .vertical)
                    .focused($typing)
                    .lineLimit(1...5)
                    .padding(.horizontal, 16).padding(.vertical, 11)
                    .glass(RoundedRectangle(cornerRadius: 22, style: .continuous))
                let empty = draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                Button { Task { await send() } } label: {
                    Group {
                        if sending { ProgressView().tint(.white) }
                        else { Image(systemName: empty ? "mic" : "arrow.up").font(.system(size: 18, weight: .bold)) }
                    }
                    .frame(width: 44, height: 44)
                    .background(empty ? Color.clear : Theme.accent, in: Circle())
                    .glassCircle()
                }
                .buttonStyle(.plain)
                .disabled(sending || empty)
                .accessibilityLabel("Отправить")
            }
        }
        .padding(.horizontal, 10).padding(.bottom, 6)
    }

    private func poll() async {
        while !Task.isCancelled {
            await load()
            try? await Task.sleep(nanoseconds: 3_000_000_000)
        }
    }

    private func load() async {
        do {
            let fresh = try await API.shared.get("/api/chats/\(chat.id)/messages", as: [Message].self)
            if fresh != messages { messages = fresh }
        } catch {
            if !(error is CancellationError) { problem = error.localizedDescription }
        }
    }

    private func send() async {
        let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        sending = true
        defer { sending = false }
        do {
            let sent = try await API.shared.post("/api/chats/\(chat.id)/messages", ReplyMessageInput(content: text, replyToId: replyTo?.id), as: Message.self)
            draft = ""
            replyTo = nil
            messages.append(sent)
        } catch {
            problem = error.localizedDescription
        }
    }

    private func sendPhoto(_ item: PhotosPickerItem) async {
        sending = true
        defer { sending = false; photo = nil }
        do {
            guard let raw = try await item.loadTransferable(type: Data.self) else { return }
            // The library hands HEIC; the server stores JPEG, PNG and WebP pictures.
            let data = UIImage(data: raw)?.jpegData(compressionQuality: 0.86) ?? raw
            var fields = ["caption": draft.trimmingCharacters(in: .whitespacesAndNewlines)]
            if let reply = replyTo?.id { fields["reply_to_id"] = reply }
            let sent = try await API.shared.upload("/api/chats/\(chat.id)/messages/media", file: data, name: "photo.jpg", mime: "image/jpeg", fields: fields, as: Message.self)
            draft = ""
            replyTo = nil
            messages.append(sent)
        } catch {
            problem = error.localizedDescription
        }
    }

    private func react(_ message: Message, _ emoji: String) async {
        do {
            let fresh = try await API.shared.post("/api/chats/\(chat.id)/messages/\(message.id)/reactions", ReactionInput(emoji: emoji), as: Message.self)
            if let index = messages.firstIndex(where: { $0.id == message.id }) { messages[index] = fresh }
        } catch { problem = error.localizedDescription }
    }

    private func claim(_ message: Message) async {
        do {
            let fresh = try await API.shared.post("/api/chats/\(chat.id)/messages/\(message.id)/claim-gift", as: Message.self)
            if let index = messages.firstIndex(where: { $0.id == message.id }) { messages[index] = fresh }
        } catch { problem = error.localizedDescription }
    }

    private func remove(_ message: Message, scope: String) async {
        do {
            try await API.shared.delete("/api/chats/\(chat.id)/messages/\(message.id)?scope=\(scope)")
            messages.removeAll { $0.id == message.id }
        } catch { problem = error.localizedDescription }
    }
}

struct MessageView: View {
    let message: Message
    let peerName: String?
    var isGroup = false
    var react: (String) -> Void = { _ in }
    var claim: () -> Void = {}

    var body: some View {
        let mine = message.isMine == true
        Group {
            if let gift = message.gift {
                VStack(spacing: 8) {
                    GiftCard(gift: gift, fromName: message.sender?.name ?? peerName, mine: mine, time: DateText.time(message.createdAt))
                    if message.giftClaimable == true {
                        Button(action: claim) {
                            Text("Забрать подарок").font(.system(size: 15, weight: .semibold))
                                .padding(.horizontal, 20).frame(height: 40)
                                .background(Theme.accent, in: Capsule())
                        }
                        .buttonStyle(.plain)
                    } else if let winner = message.giftClaimedBy {
                        Text("Забрал(а) \(winner.name)").font(.system(size: 13, weight: .semibold))
                            .padding(.horizontal, 10).padding(.vertical, 4).glassCapsule()
                    }
                    reactionsRow(mine: mine)
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 6)
            } else if message.service == true {
                Text(message.content ?? "")
                    .font(.system(size: 13, weight: .semibold))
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

    private func bubble(mine: Bool) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            if isGroup && !mine, let sender = message.sender {
                Text(sender.name).font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.palette(for: sender.name).1)
            }
            if let from = message.forwardedFrom {
                Text("Переслано от \(from.name)").font(.system(size: 12, weight: .semibold)).foregroundStyle(.white.opacity(0.75))
            }
            if let quote = message.replyTo {
                HStack(spacing: 6) {
                    Rectangle().fill(mine ? Color.white : Theme.accent).frame(width: 2.5)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(quote.senderName ?? "").font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(mine ? Color.white : Theme.accent)
                        Text(quote.content ?? "").font(.system(size: 13)).lineLimit(1).foregroundStyle(.white.opacity(0.75))
                    }
                }
                .padding(.vertical, 3).padding(.trailing, 8)
                .background((mine ? Color.white : Theme.accent).opacity(0.14), in: RoundedRectangle(cornerRadius: 6))
            }
            if message.mediaKind == nil || message.mediaKind == "image", let link = API.shared.media(message.mediaUrl) {
                AsyncImage(url: link) { phase in
                    if let image = phase.image { image.resizable().scaledToFit() } else { Color.white.opacity(0.06).frame(height: 180) }
                }
                .frame(maxWidth: 240)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            } else if message.mediaUrl != nil {
                Label(mediaLabel, systemImage: message.mediaKind == "voice" ? "waveform" : "play.rectangle.fill")
                    .font(.system(size: 15, weight: .semibold))
            }
            if let name = message.fileName {
                Label(name, systemImage: "doc.fill").font(.system(size: 15, weight: .semibold)).lineLimit(1)
            }
            if let dice = message.diceValue {
                Image(systemName: "die.face.\(min(max(dice, 1), 6)).fill").font(.system(size: 44))
            }
            HStack(alignment: .lastTextBaseline, spacing: 6) {
                if let text = message.content, !text.isEmpty { Text(text).font(.system(size: 16)) }
                Spacer(minLength: 0)
                HStack(spacing: 2) {
                    if message.editedAt != nil { Text("ред.") }
                    Text(DateText.time(message.createdAt))
                    if mine {
                        Image(systemName: message.read == true ? "checkmark.circle.fill" : "checkmark")
                            .font(.system(size: 10, weight: .bold))
                    }
                }
                .font(.system(size: 11)).foregroundStyle(.white.opacity(0.6))
                .fixedSize()
            }
        }
        .padding(.horizontal, 11).padding(.vertical, 7)
        .background(mine ? AnyShapeStyle(LinearGradient(colors: [Color(hex: 0x3f9bf2), Color(hex: 0x2b7fd6)], startPoint: .top, endPoint: .bottom)) : AnyShapeStyle(Color(hex: 0x26262e)),
                    in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .fixedSize(horizontal: false, vertical: true)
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
        if let reactions = message.reactions, !reactions.isEmpty {
            HStack(spacing: 4) {
                ForEach(reactions, id: \.emoji) { reaction in
                    Button { react(reaction.emoji) } label: {
                        Text("\(reaction.emoji) \(reaction.count)").font(.system(size: 13, weight: .semibold))
                            .padding(.horizontal, 8).frame(height: 26)
                            .background(reaction.mine == true ? Theme.accent : Color.white.opacity(0.14), in: Capsule())
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }
}
