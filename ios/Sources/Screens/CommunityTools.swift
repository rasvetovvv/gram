import SwiftUI
import PhotosUI

struct FeaturedCommunities: View {
    let slugs: [String]
    @State private var matches: [CommunityInfo] = []

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if !matches.isEmpty {
                Text("СООБЩЕСТВА").font(.gram(12, .semibold)).foregroundStyle(Theme.muted)
                ForEach(matches) { item in
                    NavigationLink {
                        CommunityPage(slug: item.slug)
                    } label: {
                        HStack(spacing: 12) {
                            AvatarView(url: item.avatarUrl, name: item.title, size: 44)
                            VStack(alignment: .leading, spacing: 3) {
                                HStack(spacing: 4) {
                                    Text(item.title).font(.gram(16, .semibold)).lineLimit(1)
                                    if item.isVerified { VerifiedMark(size: 14) }
                                }
                                Text("@\(item.slug) · \(item.membersCount) участн.")
                                    .font(.subheadline).foregroundStyle(Theme.muted).lineLimit(1)
                            }
                            Spacer(minLength: 0)
                            Image(systemName: "chevron.right").font(.footnote).foregroundStyle(Theme.muted)
                        }.padding(12).background(Theme.surface, in: RoundedRectangle(cornerRadius: 16))
                    }.buttonStyle(.plain)
                }
            }
        }
        .task(id: slugs) {
            var found: [CommunityInfo] = []
            matches = []
            for name in slugs {
                guard !Task.isCancelled else { return }
                if let item = try? await API.shared.get("/api/communities/" + name, as: CommunityInfo.self),
                   !Task.isCancelled, !found.contains(where: { $0.id == item.id }) {
                    found.append(item)
                    matches = found
                }
            }
        }
    }
}

struct ProfileCommunityPicker: View {
    @Binding var selected: [String]
    let limit: Int
    @State private var choices: [CommunityInfo]?
    @State private var problem: String?
    var body: some View {
        List {
            if let choices {
                Section {
                    ForEach(choices) { item in
                        let picked = selected.firstIndex(of: item.slug)
                        Button {
                            if let index = selected.firstIndex(of: item.slug) { selected.remove(at: index) }
                            else if selected.count < limit { selected.append(item.slug) }
                        } label: {
                            HStack {
                                AvatarView(url: item.avatarUrl, name: item.title, size: 42)
                                VStack(alignment: .leading) {
                                    Text(item.title).foregroundStyle(.primary)
                                    Text("@" + item.slug).font(.subheadline).foregroundStyle(Theme.muted)
                                }
                                Spacer()
                                if let picked {
                                    Text(String(picked + 1)).font(.headline).foregroundStyle(Color.white)
                                        .frame(width: 26, height: 26).background(Theme.accent, in: Circle())
                                } else { Image(systemName: "circle").foregroundStyle(Theme.muted) }
                            }
                        }.disabled(picked == nil && selected.count >= limit)
                    }
                    ForEach(selected.filter { slug in !choices.contains { $0.slug == slug } }, id: \.self) { slug in
                        Button("Убрать @\(slug)", role: .destructive) { selected.removeAll { $0 == slug } }
                    }
                    if choices.isEmpty { Text("У вас пока нет сообществ. Создать своё можно в разделе «Обзор».") }
                } header: { Text("Выбрано \(selected.count) из \(limit)") } footer: {
                    Text("Карточки появятся в порядке выбора. Вернитесь в профиль и нажмите «Сохранить».")
                }
            } else if let problem {
                Text(problem).foregroundStyle(Theme.unread)
                Button("Повторить") { Task { await load() } }
            } else { ProgressView() }
        }
        .navigationTitle("Мои сообщества").navigationBarTitleDisplayMode(.inline)
        .task { await load() }
    }

    private func load() async {
        problem = nil
        do {
            let mine: [CommunityInfo] = try await API.shared.get("/api/communities?mine=true")
            choices = mine.filter(\.isOwner)
        } catch { if !Task.isCancelled { problem = error.localizedDescription } }
    }
}

struct CommunityMembers: View {
    let info: CommunityInfo
    @State private var members: [CommunityMember]?
    @State private var query = ""
    @State private var proposed: CommunityMember?
    @State private var busy = false
    @State private var problem: String?
    private var path: String { "/api/communities/" + info.slug }

    var body: some View {
        List {
            if let problem {
                Text(problem).foregroundStyle(Theme.unread)
                Button("Обновить список") { Task { await load() } }
            }
            if let members {
                let shown = members.filter {
                    query.isEmpty || $0.user.name.localizedCaseInsensitiveContains(query) ||
                        ("@" + $0.user.username).localizedCaseInsensitiveContains(query)
                }
                if shown.isEmpty { Text("Никого не найдено").foregroundStyle(Theme.muted) }
                ForEach(shown) { item in
                    HStack {
                        Button { person = item.user } label: {
                            HStack {
                                AvatarView(url: item.user.avatarUrl, name: item.user.name, size: 44)
                                VStack(alignment: .leading) {
                                    NameLine(user: item.user)
                                    Text("@\(item.user.username) · \(item.description)")
                                        .font(.footnote).foregroundStyle(Theme.muted)
                                }
                            }.contentShape(Rectangle())
                        }.buttonStyle(.plain)
                        Spacer()
                        if info.isOwner && item.role != "owner" {
                            Button { proposed = item } label: {
                                Image(systemName: "ellipsis.circle").frame(width: 40, height: 40)
                            }.buttonStyle(.borderless).accessibilityLabel("Права @\(item.user.username)")
                        }
                    }
                }
                if info.membersCount > members.count { Text("Показано \(members.count) из \(info.membersCount)").foregroundStyle(Theme.muted) }
            } else if problem == nil { ProgressView() }
        }
        .disabled(busy)
        .navigationTitle("Участники").navigationBarTitleDisplayMode(.inline)
        .navigationDestination(item: $person) { ProfileView(username: $0.username) }
        .searchable(text: $query, prompt: "Имя или ник в списке")
        .task { await load() }.refreshable { await load() }
        .confirmationDialog("Права участника", isPresented: Binding(get: { proposed != nil }, set: { if !$0 { proposed = nil } }),
                            titleVisibility: .visible, presenting: proposed) { item in
            if item.role == "admin" {
                Button("Снять права у @\(item.user.username)", role: .destructive) { Task { await change(item) } }
            } else {
                Button("Назначить @\(item.user.username) администратором") { Task { await change(item) } }
            }
        } message: { _ in
            Text("Администраторы публикуют записи и истории от имени сообщества и меняют его оформление.")
        }
    }

    @State private var person: User?
    private func load() async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            members = try await API.shared.get(path + "/members?limit=200")
            problem = nil
        } catch { if !Task.isCancelled { problem = error.localizedDescription } }
    }

    private func change(_ item: CommunityMember) async {
        guard info.isOwner, !busy, item.role != "owner" else { return }
        busy = true
        do {
            let rows: [CommunityMember]
            if item.role == "admin" {
                rows = try await API.shared.delete(path + "/admins/" + item.user.username, as: [CommunityMember].self)
            } else {
                rows = try await API.shared.post(path + "/admins", ["username": item.user.username])
            }
            members = rows
            busy = false
            await load()
        } catch { busy = false; problem = error.localizedDescription }
    }
}

struct CommunityGifts: View {
    let info: CommunityInfo
    @State private var gifts: [GiftSummary]?
    @State private var selected: GiftSummary?
    @State private var problem: String?

    var body: some View {
        ScrollView {
            VStack(spacing: 18) {
                NavigationLink { GiftShopView(community: info) } label: {
                    Label("Подарить сообществу", systemImage: "gift.fill")
                        .frame(maxWidth: .infinity).padding(.vertical, 6)
                }.buttonStyle(.borderedProminent).buttonBorderShape(.capsule)
                if let problem {
                    Text(problem).foregroundStyle(Theme.unread)
                    Button("Повторить") { Task { await load() } }
                }
                if let gifts {
                    if gifts.isEmpty {
                        ContentUnavailableView("Пока нет подарков", systemImage: "gift")
                    }
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 102), spacing: 9)], spacing: 16) {
                        ForEach(gifts) { gift in
                            Button { selected = gift } label: {
                                VStack(spacing: 6) {
                                    GiftTile(gift: gift)
                                    Text(gift.name ?? "Подарок").lineLimit(1).font(.gram(13, .semibold))
                                }
                            }.buttonStyle(.plain)
                                .accessibilityIdentifier("community.gift." + gift.id)
                        }
                    }
                } else if problem == nil { ProgressView() }
            }.padding()
        }
        .navigationTitle("Подарки").navigationBarTitleDisplayMode(.inline)
        .sheet(item: $selected) { GiftSheet(gift: $0).presentationDetents([.medium, .large]) }
        .task { await load() }.refreshable { await load() }
    }

    private func load() async {
        do {
            gifts = try await API.shared.get("/api/communities/\(info.slug)/gifts")
            problem = nil
        } catch { if !Task.isCancelled { problem = error.localizedDescription } }
    }
}

struct CommunityEditor: View {
    let item: CommunityInfo
    let changed: (CommunityInfo) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var title: String
    @State private var about: String
    @State private var category: String
    @State private var location: String
    @State private var website: String
    @State private var avatar: PhotosPickerItem?
    @State private var cover: PhotosPickerItem?
    @State private var saving = false
    @State private var problem: String?

    init(item: CommunityInfo, changed: @escaping (CommunityInfo) -> Void) {
        self.item = item
        self.changed = changed
        _title = State(initialValue: item.title)
        _about = State(initialValue: item.description)
        _category = State(initialValue: item.category ?? "")
        _location = State(initialValue: item.location ?? "")
        _website = State(initialValue: item.websiteUrl ?? "")
    }

    private var name: String { title.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var address: String { website.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var valid: Bool {
        !name.isEmpty && name.unicodeScalars.count <= 100 && about.unicodeScalars.count <= 500 &&
        category.unicodeScalars.count <= 60 && location.unicodeScalars.count <= 80 && address.unicodeScalars.count <= 500 &&
        (address.isEmpty || URL(string: address).flatMap(GramLink.init) != nil || address == item.websiteUrl)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    PhotosPicker(selection: $avatar, matching: .images) {
                        Label(avatar == nil ? "Выбрать фото" : "Фото выбрано", systemImage: avatar == nil ? "camera" : "checkmark")
                    }
                    PhotosPicker(selection: $cover, matching: .images) {
                        Label(cover == nil ? "Выбрать обложку" : "Обложка выбрана", systemImage: cover == nil ? "photo" : "checkmark")
                    }
                }
                Section("О сообществе") {
                    TextField("Название", text: $title)
                    TextField("Описание", text: $about, axis: .vertical).lineLimit(2...5)
                    TextField("Тема", text: $category)
                    TextField("Город", text: $location)
                    TextField("Сайт https://…", text: $website).keyboardType(.URL)
                        .autocorrectionDisabled().textInputAutocapitalization(.never)
                }
                if !valid {
                    Text("Укажите название до 100 знаков. Описание до 500, тема до 60, город до 80. Для сайта нужна ссылка с https:// или http:// до 500 знаков.").font(.footnote)
                }
                if let problem { Text(problem).foregroundStyle(Theme.unread) }
            }
            .disabled(saving)
            .navigationTitle("Настройки сообщества").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Закрыть") { dismiss() }.disabled(saving) }
                ToolbarItem(placement: .confirmationAction) {
                    if saving { ProgressView() }
                    else { Button("Готово") { Task { await save() } }.disabled(!valid) }
                }
            }
        }.interactiveDismissDisabled(saving)
    }

    private func upload(_ photo: PhotosPickerItem, kind: String) async throws -> CommunityInfo {
        let size: CGFloat = kind == "cover" ? 1920 : 1024
        guard let data = try await photo.loadTransferable(type: Data.self), let image = UIImage(data: data),
              let thumb = await image.byPreparingThumbnail(ofSize: CGSize(width: size, height: size)),
              let encoded = thumb.jpegData(compressionQuality: 0.88) else {
            throw API.Failure(status: 0, message: "Не удалось прочитать изображение.")
        }
        return try await API.shared.upload("/api/communities/\(item.slug)/\(kind)", file: encoded, name: kind + ".jpg", mime: "image/jpeg")
    }

    private func save() async {
        guard !saving, item.editable, valid else { return }
        saving = true
        defer { saving = false }
        let fields = ["title": name, "description": about, "category": category, "location": location, "website_url": address]
        var partial = false
        do {
            let info: CommunityInfo = try await API.shared.patch("/api/communities/" + item.slug, fields)
            changed(info)
            partial = true
            if let picture = avatar { changed(try await upload(picture, kind: "avatar")); avatar = nil }
            if let picture = cover { changed(try await upload(picture, kind: "cover")); cover = nil }
            dismiss()
        } catch {
            problem = (partial ? "Текст сохранён. Не удалось загрузить изображение. " : "") + error.localizedDescription
        }
    }
}
