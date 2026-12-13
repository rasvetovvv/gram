import SwiftUI
import PhotosUI

/// A broadcast chat uses /ch and /api/chats. A community uses /c and its own post feed.
struct ChannelEditor: View {
    let existing: Chat?
    let complete: (Chat) -> Void
    @State private var title: String
    @State private var about: String
    @State private var isPublic: Bool
    @State private var handle: String
    @State private var reactions: Bool
    @State private var checked: ChannelAvailability?
    @State private var checkError = false
    @State private var retry = 0
    @State private var photo: PhotosPickerItem?
    @State private var picture: UIImage?
    @State private var loadingPhoto = false
    @State private var saving = false
    @State private var problem: String?
    @State private var saved: Chat?

    init(existing: Chat? = nil, complete: @escaping (Chat) -> Void) {
        self.existing = existing
        self.complete = complete
        _title = State(initialValue: existing?.title ?? "")
        _about = State(initialValue: existing?.channelDescription ?? "")
        _isPublic = State(initialValue: existing?.isPublic == true)
        _handle = State(initialValue: existing?.channelHandle ?? "")
        _reactions = State(initialValue: existing?.channelReactions != false)
    }

    private var canSetAccess: Bool { existing == nil || existing?.isOwner == true }
    private var name: String { title.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var ownAddress: Bool { existing?.channelHandle == handle }
    private var free: Bool { ownAddress || (checked?.slug == handle && checked?.available == true) }
    private var valid: Bool {
        !name.isEmpty && name.unicodeScalars.count <= 100 && about.unicodeScalars.count <= 500 &&
        (!canSetAccess || !isPublic || (ChannelDraft.validHandle(handle) && free))
    }

    var body: some View {
        Form {
            Section {
                HStack(spacing: 16) {
                    PhotosPicker(selection: $photo, matching: .images) {
                        ZStack(alignment: .bottomTrailing) {
                            if let picture {
                                Image(uiImage: picture).resizable().scaledToFill()
                                    .frame(width: 72, height: 72).clipShape(Circle())
                            } else if let url = existing?.avatarUrl {
                                AvatarView(url: url, name: name, size: 72)
                            } else {
                                Image(systemName: "megaphone.fill").font(.system(size: 28))
                                    .foregroundStyle(.white).frame(width: 72, height: 72)
                                    .background(Theme.accent.gradient, in: Circle())
                            }
                            Image(systemName: "camera.fill").font(.caption).foregroundStyle(.primary)
                                .padding(6).background(.regularMaterial, in: Circle())
                        }
                    }.buttonStyle(.plain).accessibilityLabel("Фотография канала")
                    TextField("Название канала", text: $title).font(.gram(18, .semibold))
                        .accessibilityIdentifier("channel.name")
                }.padding(.vertical, 6)
                TextField("Описание", text: $about, axis: .vertical).lineLimit(2...5)
            } footer: {
                if name.unicodeScalars.count > 100 { Text("Название до 100 символов").foregroundStyle(Theme.unread) }
                if about.unicodeScalars.count > 500 { Text("Описание до 500 символов").foregroundStyle(Theme.unread) }
            }
            if canSetAccess {
                Section {
                    accessRow(false, "Закрытый", "По приглашению", "lock.fill")
                    accessRow(true, "Публичный", "Можно найти по адресу и читать до подписки", "globe")
                    if isPublic {
                        HStack(spacing: 0) {
                            Text("imlarp.xyz/ch/").foregroundStyle(Theme.muted)
                            TextField("адрес", text: $handle)
                                .keyboardType(.asciiCapable).textInputAutocapitalization(.never).autocorrectionDisabled()
                                .accessibilityIdentifier("channel.handle")
                                .onChange(of: handle) { _, value in
                                    handle = value.lowercased().trimmingCharacters(in: CharacterSet(charactersIn: "@ "))
                                }
                        }
                    }
                } header: { Text("Кто может читать") } footer: {
                    if isPublic {
                        if !ChannelDraft.validHandle(handle) {
                            Text("От 5 до 32 латинских букв, цифр или знаков _. Начните с буквы.")
                        } else if free {
                            Text(ownAddress ? "Текущий адрес" : "Адрес свободен").foregroundStyle(Theme.online)
                        } else if checkError {
                            Button("Проверить адрес ещё раз") { retry += 1 }
                        } else if checked?.slug == handle {
                            Text("Адрес занят").foregroundStyle(Theme.unread)
                        } else { Text("Проверяем адрес…") }
                    } else if existing?.isPublic == true {
                        Text("Публичная ссылка перестанет открываться. Вместо неё появится новая ссылка для приглашения.")
                    } else { Text("Ссылку для приглашения можно скопировать в профиле канала.") }
                }
            }
            Section {
                if existing != nil { Toggle("Реакции", isOn: $reactions) }
            } footer: { Text("Публиковать записи могут владелец и администраторы. Для комментариев можно подключить обсуждение.") }
            if let problem { Text(problem).foregroundStyle(Theme.unread) }
        }
        .navigationTitle(existing == nil ? "Новый канал" : "Изменить канал")
        .navigationBarTitleDisplayMode(.inline)
        .disabled(saving)
        .navigationBarBackButtonHidden(saving)
        .interactiveDismissDisabled(saving)
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                if saving { ProgressView() }
                else {
                    Button(existing == nil ? "Создать" : "Готово") { Task { await save() } }
                        .disabled(!valid || loadingPhoto || saved != nil).accessibilityIdentifier("channel.save")
                }
            }
        }
        .task(id: "\(isPublic)-\(handle)-\(retry)") { await check() }
        .task(id: photo) {
            guard let photo else { return }
            loadingPhoto = true
            defer { if !Task.isCancelled { loadingPhoto = false } }
            do {
                guard let data = try await photo.loadTransferable(type: Data.self),
                      let image = UIImage(data: data), let thumb = await image.byPreparingThumbnail(ofSize: CGSize(width: 1024, height: 1024)) else {
                    throw API.Failure(status: 0, message: "Не удалось прочитать фотографию.")
                }
                if !Task.isCancelled { picture = thumb; problem = nil }
            } catch { if !Task.isCancelled { problem = error.localizedDescription } }
        }
        .alert("Канал сохранён без фотографии", isPresented: Binding(get: { saved != nil }, set: { _ in })) {
            Button("Продолжить") { if let saved { self.saved = nil; complete(saved) } }
        } message: { Text("Повторите загрузку фотографии в настройках канала.") }
    }

    private func accessRow(_ value: Bool, _ title: String, _ detail: String, _ symbol: String) -> some View {
        Button { isPublic = value } label: {
            HStack(spacing: 12) {
                Image(systemName: symbol).frame(width: 24).foregroundStyle(Theme.accent)
                VStack(alignment: .leading, spacing: 3) {
                    Text(title).foregroundStyle(.primary)
                    Text(detail).font(.footnote).foregroundStyle(Theme.muted)
                }
                Spacer()
                if value == isPublic { Image(systemName: "checkmark").font(.body.bold()).foregroundStyle(Theme.accent) }
            }.contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityIdentifier(value ? "channel.public" : "channel.private")
    }

    private func check() async {
        checked = nil
        checkError = false
        let requested = handle
        guard canSetAccess, isPublic, !ownAddress, ChannelDraft.validHandle(requested) else { return }
        do {
            try await Task.sleep(for: .milliseconds(350))
            let result: ChannelAvailability = try await API.shared.get("/api/chats/channels/handles/" + requested)
            if !Task.isCancelled && requested == handle { checked = result }
        } catch { if !Task.isCancelled { checkError = true } }
    }

    private func save() async {
        guard valid, !saving, saved == nil else { return }
        saving = true
        defer { saving = false }
        let payload = ChannelDraft(title: name, description: about.trimmingCharacters(in: .whitespacesAndNewlines),
                                   isPublic: canSetAccess ? isPublic : nil, handle: canSetAccess && isPublic ? handle : nil,
                                   reactions: existing == nil ? nil : reactions)
        do {
            let result: Chat
            if let existing { result = try await API.shared.patch("/api/chats/\(existing.id)/channel", payload) }
            else { result = try await API.shared.post("/api/chats/channels", payload) }
            if let picture, let data = picture.jpegData(compressionQuality: 0.88) {
                do {
                    let updated: Chat = try await API.shared.upload("/api/chats/\(result.id)/channel/avatar", file: data, name: "channel.jpg", mime: "image/jpeg")
                    complete(updated)
                } catch { saved = result }
            } else { complete(result) }
        } catch { problem = error.localizedDescription }
    }
}

enum ChannelAddress: Hashable {
    case handle(String)
    case invitation(String)
    var endpoint: String {
        switch self {
        case .handle(let handle): "/api/chats/channels/public/" + handle
        case .invitation(let code): "/api/chats/join/" + code
        }
    }

    static func search(_ query: String) -> Self? {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines)
        if let url = URL(string: q.hasPrefix("imlarp.xyz/") ? "https://" + q : q),
           url.host?.lowercased() == "imlarp.xyz", url.pathComponents.count == 3 {
            return parse(url)
        }
        let name = (q.first == "@" ? String(q.dropFirst()) : q).lowercased()
        return ChannelDraft.validHandle(name) ? .handle(name) : nil
    }

    static func parse(_ url: URL) -> Self? {
        let parts = url.pathComponents
        guard parts.count == 3 else { return nil }
        if parts[1] == "ch", ChannelDraft.validHandle(parts[2].lowercased()) { return .handle(parts[2].lowercased()) }
        if parts[1] == "join", parts[2].range(of: #"\A[a-zA-Z0-9_-]{1,64}\z"#, options: .regularExpression) != nil {
            return .invitation(parts[2])
        }
        return nil
    }
}

struct ChannelSearchResult: View {
    let query: String
    @State private var found: ChatInvitation?
    @State private var checked: ChannelAddress?
    var body: some View {
        let address = ChannelAddress.search(query)
        Group {
            if let address, checked == address, let found {
                HStack(spacing: 12) {
                    AvatarView(url: found.avatarUrl, name: found.title, size: 46)
                    VStack(alignment: .leading, spacing: 4) {
                        Label(found.title, systemImage: found.isChannel ? "megaphone.fill" : "person.2.fill").font(.headline)
                        Text(found.isChannel ? "Канал · \(found.membersCount) подписч." : "Приглашение в группу")
                            .font(.subheadline).foregroundStyle(Theme.muted)
                    }
                    Spacer()
                    Image(systemName: "chevron.right").foregroundStyle(Theme.muted)
                }.rowLink(address)
            }
        }
        .task(id: address) {
            checked = nil
            guard let address else { return }
            do {
                try await Task.sleep(for: .milliseconds(350))
                let result = try await API.shared.get(address.endpoint, as: ChatInvitation.self)
                if !Task.isCancelled { found = result; checked = address }
            } catch { if !Task.isCancelled { found = nil } }
        }
    }
}

struct ChannelPreview: View {
    let address: ChannelAddress
    let open: (Chat) -> Void
    @State private var preview: ChatInvitation?
    @State private var posts: [Message] = []
    @State private var errorText: String?
    @State private var busy = false
    @State private var photos: PhotoAlbum?
    @State private var opened: ChatDetails.Attachment?

    var body: some View {
        ScrollView {
            LazyVStack(spacing: 12) {
                if let preview {
                    AvatarView(url: preview.avatarUrl, name: preview.title, size: 94)
                    Text(preview.title).font(.gram(24, .bold)).multilineTextAlignment(.center)
                    Text(preview.isChannel ? "Канал · \(preview.membersCount) подписч." : "Группа · \(preview.membersCount) участн.")
                        .font(.subheadline).foregroundStyle(Theme.muted)
                    if let about = preview.description, !about.isEmpty {
                        Text(about).multilineTextAlignment(.center).textSelection(.enabled)
                    }
                    if !posts.isEmpty {
                        Text("Последние публикации").font(.headline).frame(maxWidth: .infinity, alignment: .leading).padding(.top)
                    }
                    ForEach(posts) { post in
                        MessageView(message: post, peerName: preview.title, open: { file in
                            if file.kind == "image" {
                                photos = PhotoAlbum.messages(posts, selected: post.id, title: preview.title)
                            } else { opened = file }
                        })
                    }
                } else if errorText == nil { ProgressView() }
                if let errorText {
                    Text(errorText).foregroundStyle(Theme.unread)
                    Button("Повторить") { Task { await load() } }
                }
            }.padding()
        }
        .background(Theme.canvas)
        .navigationTitle(preview?.isChannel == true ? "Канал" : "Приглашение")
        .navigationBarTitleDisplayMode(.inline)
        .safeAreaInset(edge: .bottom) {
            if let preview {
                Button { Task { await enter(preview) } } label: {
                    Text(preview.isMember ? "Открыть чат" : preview.isChannel ? "Подписаться" : "Вступить")
                        .frame(maxWidth: .infinity).padding(.vertical, 7)
                }.buttonStyle(.borderedProminent).buttonBorderShape(.capsule)
                    .disabled(busy).padding(.horizontal).padding(.vertical, 8).background(.ultraThinMaterial)
            }
        }
        .task { await load() }
        .refreshable { await load() }
        .sheet(item: $opened) { SharedMedia(file: $0) }
        .fullScreenCover(item: $photos) { album in
            PhotoViewer(album: album)
        }
    }

    private func load() async {
        errorText = nil
        do {
            let item: ChatInvitation = try await API.shared.get(address.endpoint)
            preview = item
            if case .handle = address {
                posts = try await API.shared.get(address.endpoint + "/posts")
            }
        } catch { if !Task.isCancelled { errorText = error.localizedDescription } }
    }

    private func enter(_ item: ChatInvitation) async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            if item.isMember {
                let info: ChatDetails = try await API.shared.get("/api/chats/\(item.chatId)/info")
                open(info.chat)
            } else {
                let chat: Chat = try await API.shared.post(address.endpoint)
                open(chat)
            }
        } catch { errorText = error.localizedDescription }
    }
}
