import SwiftUI

struct ChatsView: View {
    @Binding var tabBarHidden: Bool
    @State private var chats: [Chat] = []
    @State private var query = ""
    @State private var problem: String?
    @State private var loaded = false

    private var visible: [Chat] {
        guard !query.isEmpty else { return chats }
        return chats.filter { $0.displayTitle.localizedCaseInsensitiveContains(query) }
    }

    var body: some View {
        List {
            if let problem { Text(problem).foregroundStyle(Theme.unread).listRowBackground(Color.clear) }
            if loaded && chats.isEmpty && problem == nil {
                Text("Здесь будут ваши переписки. Начните чат из профиля человека.")
                    .foregroundStyle(Theme.muted).listRowBackground(Color.clear)
            }
            ForEach(visible) { chat in
                NavigationLink(value: chat) { ChatRow(chat: chat) }
                    .listRowBackground(Theme.canvas)
                    .listRowSeparatorTint(Theme.line)
            }
            TabBarClearance().listRowBackground(Color.clear).listRowSeparator(.hidden)
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(Theme.canvas)
        .navigationTitle("Чаты")
        .searchable(text: $query, prompt: "Поиск")
        .navigationDestination(for: Chat.self) { chat in
            ChatView(chat: chat)
                .onAppear { tabBarHidden = true }
                .onDisappear { tabBarHidden = false }
        }
        .refreshable { await load() }
        .task { await load() }
    }

    private func load() async {
        do {
            chats = try await API.shared.get("/api/chats", as: [Chat].self)
            problem = nil
        } catch {
            problem = error.localizedDescription
        }
        loaded = true
    }
}

struct ChatRow: View {
    let chat: Chat
    var body: some View {
        HStack(spacing: 12) {
            AvatarView(url: chat.avatar, name: chat.displayTitle, size: 54, online: chat.other?.isOnline == true)
            VStack(alignment: .leading, spacing: 3) {
                HStack {
                    Text(chat.displayTitle).font(.system(size: 16, weight: .semibold)).lineLimit(1)
                    if chat.other?.verified == true && chat.isGroup != true { VerifiedMark() }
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
                    }
                }
            }
        }
        .padding(.vertical, 4)
    }
}

/// A conversation: messages over the chat background, the glass title and message field.
struct ChatView: View {
    let chat: Chat
    @State private var messages: [Message] = []
    @State private var draft = ""
    @State private var problem: String?
    @State private var sending = false

    var body: some View {
        ZStack {
            wallpaper.ignoresSafeArea()
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(spacing: 4) {
                        ForEach(messages) { message in
                            MessageView(message: message, peerName: chat.other?.name).id(message.id)
                        }
                        Color.clear.frame(height: 8).id("bottom")
                    }
                    .padding(.horizontal, 10)
                    .padding(.top, 8)
                }
                .onChange(of: messages.count) { _, _ in withAnimation { proxy.scrollTo("bottom") } }
            }
        }
        .safeAreaInset(edge: .bottom) { composer }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .principal) {
                VStack(spacing: 0) {
                    NameLine(user: chat.other.map { user in var copy = user; copy.displayName = chat.displayTitle; return copy },
                             font: .system(size: 15, weight: .semibold))
                    Text(chat.other?.isOnline == true ? "в сети" : "был(а) недавно")
                        .font(.system(size: 12)).foregroundStyle(chat.other?.isOnline == true ? Theme.online : Theme.muted)
                }
                .padding(.horizontal, 14).padding(.vertical, 5)
                .glassCapsule()
            }
            ToolbarItem(placement: .topBarTrailing) {
                AvatarView(url: chat.avatar, name: chat.displayTitle, size: 36)
            }
        }
        .task { await poll() }
    }

    private var wallpaper: some View {
        ZStack {
            Color(hex: 0x121222)
            RadialGradient(colors: [Color(hex: 0xa984ff).opacity(0.5), .clear], center: UnitPoint(x: 0.15, y: 0.2), startRadius: 0, endRadius: 320)
            RadialGradient(colors: [Theme.accent.opacity(0.45), .clear], center: UnitPoint(x: 0.85, y: 0.35), startRadius: 0, endRadius: 300)
            RadialGradient(colors: [Color(hex: 0x5fd97a).opacity(0.3), .clear], center: UnitPoint(x: 0.4, y: 0.9), startRadius: 0, endRadius: 320)
        }
    }

    private var composer: some View {
        HStack(alignment: .bottom, spacing: 8) {
            GlassIconButton(systemName: "paperclip", label: "Прикрепить") {}
            TextField("Сообщение", text: $draft, axis: .vertical)
                .lineLimit(1...5)
                .padding(.horizontal, 16).padding(.vertical, 11)
                .glass(RoundedRectangle(cornerRadius: 22, style: .continuous))
            Button { Task { await send() } } label: {
                Image(systemName: draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "mic" : "arrow.up")
                    .font(.system(size: 18, weight: .bold))
                    .frame(width: 44, height: 44)
                    .background(draft.isEmpty ? Color.clear : Theme.accent, in: Circle())
                    .glassCircle()
            }
            .buttonStyle(.plain)
            .disabled(sending)
            .accessibilityLabel("Отправить")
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
            if fresh.map(\.id) != messages.map(\.id) { messages = fresh }
        } catch {
            problem = error.localizedDescription
        }
    }

    private func send() async {
        let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        sending = true
        defer { sending = false }
        do {
            let sent = try await API.shared.post("/api/chats/\(chat.id)/messages", SendMessageInput(content: text), as: Message.self)
            draft = ""
            messages.append(sent)
        } catch {
            problem = error.localizedDescription
        }
    }
}

struct MessageView: View {
    let message: Message
    let peerName: String?

    var body: some View {
        let mine = message.isMine == true
        Group {
            if let gift = message.gift {
                GiftCard(gift: gift, fromName: message.sender?.name ?? peerName, mine: mine, time: DateText.time(message.createdAt))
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
                    VStack(alignment: .trailing, spacing: 2) {
                        if message.mediaKind == "image", let link = API.shared.media(message.mediaUrl) {
                            AsyncImage(url: link) { phase in
                                if let image = phase.image { image.resizable().scaledToFit() } else { Color.white.opacity(0.06).frame(height: 180) }
                            }
                            .frame(maxWidth: 240)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        }
                        if let text = message.content, !text.isEmpty { Text(text).font(.system(size: 16)) }
                        Text(DateText.time(message.createdAt)).font(.system(size: 11)).foregroundStyle(.white.opacity(0.6))
                    }
                    .padding(.horizontal, 11).padding(.vertical, 7)
                    .background(mine ? AnyShapeStyle(LinearGradient(colors: [Color(hex: 0x3f9bf2), Color(hex: 0x2b7fd6)], startPoint: .top, endPoint: .bottom)) : AnyShapeStyle(Color(hex: 0x26262e)),
                                in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                    if !mine { Spacer(minLength: 60) }
                }
            }
        }
    }
}
