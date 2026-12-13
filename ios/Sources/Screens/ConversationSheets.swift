import SwiftUI
import AVKit

struct GroupEditor: View {
    var existing: ChatDetails?
    let complete: (Chat) -> Void
    @EnvironmentObject private var session: Session
    @State private var name = ""
    @State private var isPublic = false
    @State private var selected: [User] = []
    @State private var query = ""
    @State private var results: [User] = []
    @State private var fetching = false
    @State private var saving = false
    @State private var problem: String?

    private var ready: Bool {
        !saving && !selected.isEmpty && (existing != nil || (!name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && name.unicodeScalars.count <= 100))
    }

    var body: some View {
        List {
            if existing == nil {
                Section {
                    TextField("Название группы", text: $name)
                    Toggle("Открытая группа", isOn: $isPublic)
                } footer: {
                    Text(isPublic ? "По ссылке смогут вступать новые участники." : "В закрытую группу приглашает владелец.")
                }
            }
            if !selected.isEmpty {
                Section("Выбрано · \(selected.count)") {
                    ForEach(selected) { user in
                        Button { selected.removeAll { $0.id == user.id } } label: {
                            HStack { Text(user.name); Spacer(); Image(systemName: "minus.circle.fill") }
                        }
                    }
                }
            }
            Section {
                SearchField(text: $query, prompt: "Найти участника")
                if fetching { ProgressView() }
                if let problem { Text(problem).foregroundStyle(Theme.unread) }
                if !fetching && results.isEmpty && problem == nil {
                    Text(query.isEmpty ? "Введите имя или ник для поиска" : "Никого не найдено").foregroundStyle(Theme.muted)
                }
                ForEach(results) { person in
                    let active = selected.contains { $0.id == person.id }
                    Button {
                        if active { selected.removeAll { $0.id == person.id } }
                        else if selected.count < 200 { selected.append(person) }
                    } label: {
                        HStack {
                            PersonRow(user: person)
                            Image(systemName: active ? "checkmark.circle.fill" : "circle")
                                .foregroundStyle(active ? Theme.accent : Theme.muted)
                        }.contentShape(Rectangle())
                    }.buttonStyle(.plain).disabled(!active && selected.count >= 200)
                }
            }
        }
        .disabled(saving)
        .navigationTitle(existing == nil ? "Новая группа" : "Добавить участников")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button(existing == nil ? "Создать" : "Добавить") { Task { await save() } }.disabled(!ready)
            }
        }
        .task(id: query) { await lookup() }
        .interactiveDismissDisabled(saving)
    }

    private func lookup() async {
        guard let me = session.me else { return }
        fetching = true
        problem = nil
        results = []
        do {
            var people: [User]
            let key = query.trimmingCharacters(in: .whitespacesAndNewlines)
            if key.isEmpty {
                people = try await API.shared.get("/api/users/\(me.username)/following")
            } else if key.count >= 2 {
                try await Task.sleep(for: .milliseconds(260))
                let q = key.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? ""
                people = try await API.shared.get("/api/search?q=\(q)", as: SearchResults.self).people ?? []
            } else { people = [] }
            guard !Task.isCancelled else { return }
            let excluded = Set(existing?.members.map(\.id) ?? []).union([me.id])
            results = people.filter { !excluded.contains($0.id) }
        } catch { if !Task.isCancelled { problem = error.localizedDescription } }
        if !Task.isCancelled { fetching = false }
    }

    private func save() async {
        guard ready else { return }
        saving = true
        defer { saving = false }
        let members = selected.map(\.username)
        do {
            let result: Chat
            if let existing {
                result = try await API.shared.post("/api/chats/\(existing.chat.id)/members", MemberRequest(members: members))
            } else {
                let payload = GroupRequest(title: name.trimmingCharacters(in: .whitespacesAndNewlines), members: members, isPublic: isPublic)
                result = try await API.shared.post("/api/chats/groups", payload)
            }
            complete(result)
        } catch { problem = error.localizedDescription }
    }
}

struct MessageForwardSheet: View {
    let chatID: String
    let message: Message
    let complete: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var chats: [Chat] = []
    @State private var selected = Set<String>()
    @State private var query = ""
    @State private var loading = true
    @State private var sending = false
    @State private var problem: String?

    var body: some View {
        NavigationStack {
            List {
                Text(message.summary).lineLimit(3).foregroundStyle(Theme.muted)
                SearchField(text: $query)
                if let problem { Text(problem).foregroundStyle(Theme.unread) }
                if loading { ProgressView() }
                else if chats.isEmpty { Text("Нет доступных чатов").foregroundStyle(Theme.muted) }
                ForEach(chats.filter { query.isEmpty || $0.displayTitle.localizedCaseInsensitiveContains(query) }) { item in
                    let active = selected.contains(item.id)
                    Button {
                        if active { selected.remove(item.id) } else { selected.insert(item.id) }
                    } label: {
                        HStack(spacing: 10) {
                            AvatarView(url: item.avatar, name: item.displayTitle, size: 44)
                            Text(item.displayTitle).font(.gram(16, .semibold))
                            Spacer()
                            Image(systemName: active ? "checkmark.circle.fill" : "circle").foregroundStyle(active ? Theme.accent : Theme.muted)
                        }.contentShape(Rectangle())
                    }
                    .buttonStyle(.plain).disabled(!active && selected.count >= 20)
                }
            }
            .listStyle(.plain).disabled(sending)
            .navigationTitle("Переслать")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Отмена") { dismiss() }.disabled(sending) }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Отправить · \(selected.count)") { Task { await send() } }.disabled(selected.isEmpty || sending)
                }
            }
            .task {
                defer { loading = false }
                do {
                    let all = try await API.shared.get("/api/chats", as: [Chat].self)
                    chats = all.filter { $0.id != chatID && $0.writable }
                } catch { if !Task.isCancelled { problem = error.localizedDescription } }
            }
        }.interactiveDismissDisabled(sending)
    }

    private func send() async {
        guard !selected.isEmpty, !sending else { return }
        sending = true
        defer { sending = false }
        do {
            let payload = ForwardMessages(messageIds: [message.id], chatIds: Array(selected))
            let result = try await API.shared.post("/api/chats/\(chatID)/messages/forward", payload, as: ChatResult.self)
            complete(result.detail)
            dismiss()
        } catch { problem = error.localizedDescription }
    }
}

struct ConversationInfo: View {
    let initial: Chat
    @EnvironmentObject private var account: Session
    @State private var editingChannel = false
    @State private var closingGroup = false
    @State private var leavingGroup = false
    private struct Access: Encodable { let isPublic: Bool }
    @State private var confirmChannel: ChannelAction?
    private enum ChannelAction: String, Identifiable {
        case rotate = "Обновить приглашение?"
        case remove = "Удалить канал для всех?"
        case leave = "Отписаться от канала?"
        var id: String { rawValue }
    }
    let changed: (Chat) -> Void
    let locate: (String) -> Void
    @State private var pendingLocation: String?
    @State private var profile: User?
    @State private var initialFetch: Task<Void, Never>?
    @State private var info: ChatDetails?
    @State private var problem: String?
    @State private var tab = 0
    @State private var renaming = false
    @State private var newName = ""
    @State private var adding = false
    @State private var busy = false
    @State private var gift: GiftSummary?
    @State private var timer: Int?
    @State private var roleChange: ChatDetails.Member?
    @State private var removing: User?
    @State private var selectedMedia: ChatDetails.Attachment?
    @State private var album: PhotoAlbum?

    private var chat: Chat { info?.chat ?? initial }
    private var path: String { "/api/chats/\(initial.id)" }
    private let timers = [0, 86400, 604800, 2592000]
    private func label(_ seconds: Int) -> String {
        switch seconds {
        case 86400: "1 день"
        case 604800: "7 дней"
        case 2592000: "30 дней"
        default: "Выключено"
        }
    }

    var body: some View {
        List {
            VStack(spacing: 8) {
                AvatarView(url: chat.avatar, name: chat.displayTitle, size: 88)
                Text(chat.displayTitle).font(.gram(22, .bold))
                if chat.isChannel {
                    Text((chat.isPublic == true ? "Публичный канал" : "Закрытый канал") + " · " + String(chat.membersCount ?? 0) + " подписч.")
                        .font(.subheadline).foregroundStyle(Theme.muted)
                    if let text = chat.channelDescription, !text.isEmpty {
                        Text(text).font(.body).multilineTextAlignment(.center).textSelection(.enabled)
                    }
                }
                if let info {
                    Text("Сообщений · \(info.messagesCount)").font(.gram(14)).foregroundStyle(Theme.muted)
                }
            }
            .frame(maxWidth: .infinity).listRowBackground(Color.clear)
            if let problem {
                Text(problem).foregroundStyle(Theme.unread)
                if info == nil { Button("Повторить") { Task { await load() } } }
            }
            if let info {
                if chat.isChannel { channelControls }
                controls(info)
                Section {
                    Picker("Содержимое", selection: $tab) {
                        if !chat.isChannel || chat.canPublish == true { Text("Люди").tag(0) }
                        Text("Медиа").tag(1)
                        Text("Файлы").tag(2)
                        Text("Ссылки").tag(3)
                        if !chat.isChannel { Text("Дары").tag(4) }
                    }.pickerStyle(.segmented)
                    shelf(info)
                }
            } else if problem == nil { ProgressView() }
        }
        .disabled(busy)
        .navigationTitle(chat.isChannel ? "О канале" : "О чате").navigationBarTitleDisplayMode(.inline)
        .navigationDestination(item: $profile) { user in ProfileView(username: user.username) }
        .onAppear {
            if (chat.isChannel && chat.canPublish != true) || (Demo.enabled && Demo.screen == "history") { tab = 1 }
            initialFetch?.cancel()
            initialFetch = Task { await load() }
        }
        .onDisappear { initialFetch?.cancel(); initialFetch = nil }
        .refreshable { await load() }
        .confirmationDialog("Закрыть группу?", isPresented: $closingGroup, titleVisibility: .visible) {
            Button("Закрыть доступ по ссылке", role: .destructive) { update("/access", Access(isPublic: false)) }
        } message: { Text("Приглашение перестанет действовать. Текущие участники останутся в группе.") }
        .confirmationDialog("Выйти из группы?", isPresented: $leavingGroup, titleVisibility: .visible) {
            Button("Выйти", role: .destructive) { Task { await channelAction(.leave) } }
        }
        .navigationDestination(isPresented: $editingChannel) {
            ChannelEditor(existing: chat) { value in
                changed(value)
                editingChannel = false
                Task { await load() }
            }
        }
        .confirmationDialog(confirmChannel?.rawValue ?? "", isPresented: Binding(get: { confirmChannel != nil }, set: { if !$0 { confirmChannel = nil } }), titleVisibility: .visible, presenting: confirmChannel) { action in
            Button(action == .rotate ? "Обновить" : action == .leave ? "Отписаться" : "Удалить канал", role: .destructive) {
                Task { await channelAction(action) }
            }
        } message: { action in
            Text(action == .rotate ? "Старая ссылка перестанет действовать." : action == .remove ? "Все подписчики потеряют доступ к публикациям. Действие необратимо." : "Канал исчезнет из списка чатов. Для повторного входа в закрытый канал потребуется приглашение.")
        }
        .navigationDestination(isPresented: $adding) {
            if let info {
                GroupEditor(existing: info) { value in
                    changed(value)
                    adding = false
                    Task { await load() }
                }
            }
        }
        .sheet(item: $gift) { GiftSheet(gift: $0).presentationDetents([.medium, .large]) }
        .sheet(item: $selectedMedia) { file in SharedMedia(file: file) }
        .fullScreenCover(item: $album, onDismiss: {
            if let id = pendingLocation { pendingLocation = nil; locate(id) }
        }) { photos in
            PhotoViewer(album: photos, jumpOnly: true) { action in
                if case .jump(let id) = action { pendingLocation = id }
            }
        }
        .alert("Название группы", isPresented: $renaming) {
            TextField("Название", text: $newName)
            Button("Отмена", role: .cancel) {}
            Button("Готово") { update("", GroupName(title: newName.trimmingCharacters(in: .whitespacesAndNewlines))) }
                .disabled(newName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || newName.count > 100)
        }
        .confirmationDialog("Изменить автоудаление для всех?", isPresented: Binding(get: { timer != nil }, set: { if !$0 { timer = nil } }), titleVisibility: .visible, presenting: timer) { seconds in
            Button(label(seconds)) { update("/autodelete", TimerRequest(seconds: seconds)) }
        }
        .confirmationDialog(roleChange?.isChannelAdmin == true ? "Снять права администратора?" : "Назначить администратором?", isPresented: Binding(get: { roleChange != nil }, set: { if !$0 { roleChange = nil } }), titleVisibility: .visible, presenting: roleChange) { member in
            Button(member.isChannelAdmin == true ? "Снять права" : "Назначить") {
                Task { await toggleAdmin(member) }
            }
        } message: { member in
            Text("@\(member.user.username) " + (member.isChannelAdmin == true ? "больше не сможет публиковать записи." : "сможет публиковать записи, менять оформление канала и управлять реакциями."))
        }
        .confirmationDialog(chat.isChannel ? "Удалить подписчика из канала?" : "Удалить участника из группы?", isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }), titleVisibility: .visible, presenting: removing) { person in
            Button("Удалить \(person.name)", role: .destructive) { Task { await remove(person) } }
        }
    }

    @ViewBuilder private var channelControls: some View {
        Section {
            if let url = chat.channelLink {
                ShareLink(item: url) {
                    Label(chat.isPublic == true ? "Поделиться каналом" : "Пригласить по ссылке", systemImage: "square.and.arrow.up")
                }
                Button {
                    UIPasteboard.general.url = url
                } label: { Label(url.absoluteString, systemImage: "doc.on.doc").font(.footnote).lineLimit(1) }
            }
            if chat.canPublish == true {
                Button { editingChannel = true } label: { Label("Изменить канал", systemImage: "pencil") }
            }
            if chat.isOwner == true && chat.isPublic != true {
                Button { confirmChannel = .rotate } label: { Label("Обновить приглашение", systemImage: "arrow.triangle.2.circlepath") }
            }
            if chat.isOwner == true || chat.hasDiscussion == true {
                Button { Task { await openDiscussion() } } label: {
                    Label(chat.hasDiscussion == true ? "Открыть обсуждение" : "Подключить обсуждение", systemImage: "bubble.left.and.bubble.right")
                }
            }
            Button(role: .destructive) { confirmChannel = chat.isOwner == true ? .remove : .leave } label: {
                Label(chat.isOwner == true ? "Удалить канал" : "Отписаться", systemImage: chat.isOwner == true ? "trash" : "rectangle.portrait.and.arrow.right")
            }
        }
    }

    private func channelAction(_ action: ChannelAction) async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            switch action {
            case .rotate:
                changed(try await API.shared.post(path + (chat.isChannel ? "/channel/invite" : "/invite"), as: Chat.self))
                await load()
                return
            case .remove: try await API.shared.delete(path + "/channel")
            case .leave:
                guard let username = account.me?.username else { return }
                try await API.shared.delete(path + "/members/" + username)
            }
            NotificationCenter.default.post(name: .gramChannelClosed, object: chat.id)
        } catch { problem = error.localizedDescription }
    }

    private func toggleAdmin(_ member: ChatDetails.Member) async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            _ = try await API.shared.patch(path + "/channel/admins/" + member.user.username,
                                          ChannelRole(isAdmin: member.isChannelAdmin != true), as: Ignored.self)
            await load()
        } catch { problem = error.localizedDescription }
    }

    private func openDiscussion() async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            let group: Chat = try await API.shared.post(path + "/channel/discussion")
            NotificationCenter.default.post(name: .gramEnterChat, object: group)
        } catch { problem = error.localizedDescription }
    }

    @ViewBuilder private func controls(_ details: ChatDetails) -> some View {
        Section {
            if chat.kind == "direct", let user = chat.other {
                Button { profile = user } label: {
                    HStack {
                        Label("Профиль", systemImage: "person")
                        Spacer()
                        Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(Theme.muted)
                    }.contentShape(Rectangle())
                }.accessibilityIdentifier("info.peer.profile")
                NavigationLink { GiftShopView(recipient: user.username) } label: { Label("Подарить", systemImage: "gift") }
            }
            Button { update("/state", ChatStateInput(muted: chat.muted != true)) } label: {
                Label(chat.muted == true ? "Включить уведомления" : "Выключить уведомления", systemImage: chat.muted == true ? "bell" : "bell.slash")
            }
            if chat.writable {
                Menu {
                    ForEach(timers, id: \.self) { seconds in
                        Button(label(seconds)) { timer = seconds }
                    }
                } label: {
                    HStack { Label("Автоудаление", systemImage: "timer"); Spacer(); Text(label(chat.autodeleteSeconds ?? 0)).foregroundStyle(Theme.muted) }
                }
            }
            if !chat.isChannel && chat.isGroup == true {
                if chat.isOwner == true && chat.canInvite == true {
                    Button {
                        if chat.isPublic == true { closingGroup = true }
                        else { update("/access", Access(isPublic: true)) }
                    } label: {
                        Label(chat.isPublic == true ? "Закрыть группу" : "Разрешить вход по ссылке",
                              systemImage: chat.isPublic == true ? "lock.fill" : "link.badge.plus")
                    }
                    if chat.isPublic == true {
                        Button { confirmChannel = .rotate } label: { Label("Обновить приглашение", systemImage: "arrow.triangle.2.circlepath") }
                    }
                }
                if chat.isPublic == true, let code = chat.inviteCode {
                    ShareLink(item: API.shared.url("/join/" + code)) { Label("Пригласить по ссылке", systemImage: "square.and.arrow.up") }
                    Button { UIPasteboard.general.url = API.shared.url("/join/" + code) } label: { Label("Копировать ссылку", systemImage: "doc.on.doc") }
                }
                if chat.isOwner != true {
                    Button(role: .destructive) { leavingGroup = true } label: { Label("Выйти из группы", systemImage: "rectangle.portrait.and.arrow.right") }
                }
            }
            if !chat.isChannel && chat.isGroup == true && chat.isOwner == true && chat.canInvite == true {
                Button { newName = chat.title ?? ""; renaming = true } label: { Label("Переименовать", systemImage: "pencil") }
            }
            if chat.isGroup == true && chat.canInvite == true {
                Button { adding = true } label: { Label(chat.isChannel ? "Добавить подписчиков" : "Добавить участников", systemImage: "person.badge.plus") }
            }
        }
    }

    @ViewBuilder private func shelf(_ details: ChatDetails) -> some View {
        switch tab {
        case 0:
            ForEach(details.members) { member in
                HStack {
                    Button { profile = member.user } label: {
                        PersonRow(user: member.user, subtitle: member.isOwner ? "Владелец" : member.isChannelAdmin == true ? "Администратор" : "@\(member.user.username)")
                            .frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
                    }.buttonStyle(.plain)
                    if chat.isChannel && chat.isOwner == true && !member.isOwner {
                        Menu {
                            Button(member.isChannelAdmin == true ? "Снять права" : "Назначить администратором") {
                                roleChange = member
                            }
                            Button("Удалить из канала", role: .destructive) { removing = member.user }
                        } label: { Image(systemName: "ellipsis.circle").frame(width: 44, height: 44) }
                        .buttonStyle(.borderless).accessibilityLabel("Права участника \(member.user.name)")
                    }
                }
                .swipeActions(allowsFullSwipe: false) {
                    if chat.isOwner == true && chat.isGroup == true && !member.isOwner {
                        Button("Удалить", role: .destructive) { removing = member.user }
                        if chat.isChannel {
                            Button(member.isChannelAdmin == true ? "Снять права" : "Назначить") {
                                roleChange = member
                            }.tint(Theme.accent)
                        }
                    }
                }
            }
        case 1:
            if details.media.isEmpty { Text("Медиа пока нет").foregroundStyle(Theme.muted) }
            else {
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 3), count: 3), spacing: 3) {
                    ForEach(details.media) { file in
                        Button {
                            if file.kind == "image" {
                                let items = details.media.reversed().compactMap { item -> GalleryPhoto? in
                                    guard item.kind == "image", let url = API.shared.media(item.url) else { return nil }
                                    return GalleryPhoto(id: item.messageId, url: url,
                                                        title: item.senderName ?? chat.displayTitle, date: item.createdAt)
                                }
                                album = PhotoAlbum(items, selected: file.messageId)
                            } else { selectedMedia = file }
                        } label: {
                            Color.clear.aspectRatio(1, contentMode: .fit)
                                .overlay {
                                    if file.kind == "image" {
                                        SharedPhotoTile(path: file.url)
                                    } else {
                                        ZStack { Theme.tile; Image(systemName: "play.circle.fill").font(.title2) }
                                    }
                                }
                                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(file.kind == "image" ? "Фотография" : "Видео")
                        .accessibilityIdentifier("info.media." + file.messageId)
                        .contextMenu { jumpAction(file.messageId) }
                    }
                }
                .accessibilityElement(children: .contain)
                .listRowInsets(EdgeInsets(top: 4, leading: 4, bottom: 4, trailing: 4))
            }
        case 2:
            if details.files.isEmpty { Text("Файлов пока нет").foregroundStyle(Theme.muted) }
            ForEach(details.files) { file in
                HStack {
                    Button { selectedMedia = file } label: {
                        Label(file.name ?? "Документ", systemImage: "doc").lineLimit(2)
                    }
                    Spacer()
                    locationButton(file.messageId)
                }.buttonStyle(.borderless)
            }
        case 3:
            if details.links.isEmpty { Text("Ссылок пока нет").foregroundStyle(Theme.muted) }
            ForEach(Array(details.links.enumerated()), id: \.offset) { _, item in
                let raw = item.url.contains("://") ? item.url : "https://" + item.url
                if let url = URL(string: raw), ["http", "https"].contains(url.scheme?.lowercased() ?? ""), url.host != nil {
                    HStack {
                        Link(item.url, destination: url).lineLimit(2)
                        Spacer()
                        locationButton(item.messageId)
                    }.buttonStyle(.borderless)
                }
            }
        default:
            if details.gifts.isEmpty { Text("Подарков пока нет").foregroundStyle(Theme.muted) }
            ForEach(details.gifts) { item in
                Button { gift = item } label: {
                    HStack { GiftArt(gift: item, size: 52, bare: true); Text(item.name ?? "Подарок") }
                }
            }
        }
    }

    private func load() async {
        do {
            let result = try await API.shared.get(path + "/info", as: ChatDetails.self)
            if !Task.isCancelled {
                info = result
                if result.chat.isChannel && result.chat.canPublish != true && tab == 0 { tab = 1 }
                changed(result.chat)
                problem = nil
            }
        } catch { if !Task.isCancelled { problem = error.localizedDescription } }
    }

    private func update<T: Encodable>(_ route: String, _ body: T) {
        guard !busy else { return }
        busy = true
        Task {
            defer { busy = false }
            do { changed(try await API.shared.patch(path + route, body, as: Chat.self)); await load() }
            catch { problem = error.localizedDescription }
        }
    }

    private func jumpAction(_ id: String) -> some View {
        Button { locate(id) } label: { Label("Перейти к сообщению", systemImage: "bubble.left") }
    }

    private func locationButton(_ id: String) -> some View {
        Button { locate(id) } label: {
            Image(systemName: "bubble.left").frame(width: 44, height: 44)
        }.accessibilityLabel("Перейти к сообщению")
    }

    private func remove(_ user: User) async {
        busy = true
        defer { busy = false }
        do { try await API.shared.delete(path + "/members/\(user.username)"); await load() }
        catch { problem = error.localizedDescription }
    }
}

extension ChatDetails.Attachment: Identifiable {
    var id: String { messageId + ":" + kind }
}

struct SharedMedia: View {
    let file: ChatDetails.Attachment
    @Environment(\.dismiss) private var dismiss
    @State private var player: AVPlayer?
    @State private var localFile: URL?
    @State private var temporaryDirectory: URL?
    @State private var problem: String?

    var body: some View {
        NavigationStack {
            Group {
                if let problem { Text(problem).foregroundStyle(Theme.unread).padding() }
                else if file.kind == "file" {
                    if let localFile {
                        ShareLink(item: localFile) { Label("Сохранить или открыть", systemImage: "square.and.arrow.up") }
                    } else { ProgressView("Загрузка файла") }
                } else { VideoPlayer(player: player) }
            }
            .navigationTitle(file.name ?? "").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Готово") { dismiss() } } }
            .task { await open() }
            .onDisappear {
                player?.pause()
                if let temporaryDirectory { try? FileManager.default.removeItem(at: temporaryDirectory) }
            }
        }
    }

    private func open() async {
        guard let url = API.shared.media(file.url), url.scheme == "https", url.host == API.origin.host else {
            problem = "Адрес вложения недоступен"
            return
        }
        if file.kind != "file" { player = AVPlayer(url: url); return }
        do {
            let (download, response) = try await URLSession.shared.download(from: url)
            guard (response as? HTTPURLResponse)?.statusCode == 200 else {
                throw API.Failure(status: 0, message: "Не удалось скачать файл")
            }
            try Task.checkCancellation()
            let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
            let name = ((file.name ?? "") as NSString).lastPathComponent
            let safe = ["", ".", "..", "/"].contains(name) ? "file" : name
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            temporaryDirectory = dir
            let output = dir.appendingPathComponent(safe)
            try FileManager.default.moveItem(at: download, to: output)
            localFile = output
        } catch { if !Task.isCancelled { problem = error.localizedDescription } }
    }
}
