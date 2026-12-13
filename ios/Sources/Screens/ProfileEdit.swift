import SwiftUI
import PhotosUI
import UIKit

/// PATCH /api/users/me — every field optional, so a save sends only what this screen owns.
/// An empty string clears a field on the server (its validators turn "" into null).
// An omitted field keeps its old value. An explicit JSON null clears a previously saved field.
struct OptionalText: Encodable {
    let value: String?
    func encode(to encoder: Encoder) throws {
        var box = encoder.singleValueContainer()
        if let value { try box.encode(value) } else { try box.encodeNil() }
    }
}

struct ProfileUpdate: Encodable {
    var displayName: String? = nil
    var username: String? = nil
    var bio: String? = nil
    var location: String? = nil
    var roleTitle: String? = nil
    var websiteUrl: String? = nil
    var telegramUrl: String? = nil
    var githubUrl: String? = nil
    var birthday: OptionalText? = nil
    var organization: String?
    var tonWallet: String?
    var extraTags: [String]?
    var relatedUsernames: [String]?
    var profileSongUrl: String?
    var profileSongTitle: String?
    var profileSongArtist: String?
    var profileDecoration: String?
    var themeFrom: OptionalText?
    var themeTo: OptionalText?
    var profileLinks: [ProfileLinkItem]? = nil
    var featuredCommunitySlugs: [String]? = nil
    var profileColor: String? = nil
    var nameFont: String? = nil
    var nameEffect: String? = nil
    var profileEffect: String? = nil
    var profileTrail: String? = nil
    var profileLayout: String? = nil
    var profileIcons: String? = nil
    var profileTint: String? = nil
    var levelColor: String? = nil
    var avatarRing: String? = nil
    var cardFrame: String? = nil
    var cardPattern: String? = nil
    var namePlate: String? = nil
    var nameMarks: [String]? = nil
}

struct StatusUpdate: Encodable {
    var statusEmoji: String
    var statusText: String
}

struct EditableLink: Identifiable {
    let id = UUID()
    var title: String
    var url: String
}

/// «Изменить профиль», as the website's edit sheet: photo and cover, name and handle, «О себе»,
/// the details rows, links and the status line.
struct ProfileEditView: View {
    @EnvironmentObject private var session: Session
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var username = ""
    @State private var bio = ""
    @State private var role = ""
    @State private var location = ""
    @State private var organization = ""
    @State private var wallet = ""
    @State private var tags = ""
    @State private var handles: [String] = []
    @State private var track = ""
    @State private var artist = ""
    @State private var songURL = ""
    @State private var hasBirthday = false
    @State private var birthday = Date()
    @State private var website = ""
    @State private var telegram = ""
    @State private var github = ""
    @State private var links: [EditableLink] = []
    @State private var statusEmoji = ""
    @State private var statusText = ""
    @State private var avatarItem: PhotosPickerItem?
    @State private var coverItem: PhotosPickerItem?
    @State private var uploading: String?
    @State private var saving = false
    @State private var problem: String?
    @State private var loaded = false

    @State private var displayed: [String] = []
    @State private var initialDisplay: [String] = []

    private var bioLimit: Int { session.me?.isPremium == true ? 140 : 70 }

    var body: some View {
        let account = session.me
        Form {
            Section {
                VStack(spacing: 12) {
                    ZStack(alignment: .bottom) {
                        Group {
                            if let cover = API.shared.media(session.me?.coverUrl) {
                                AsyncImage(url: cover) { phase in
                                    if let image = phase.image { image.resizable().scaledToFill() } else { Theme.tile }
                                }
                            } else {
                                LinearGradient(colors: [Color(hex: 0x1f3a63), Color(hex: 0x0d0d11)], startPoint: .topTrailing, endPoint: .bottomLeading)
                            }
                        }
                        .frame(height: 120).frame(maxWidth: .infinity).clipped()
                        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                        PhotosPicker(selection: $coverItem, matching: .images) {
                            Label("Обложка", systemImage: "photo").font(.gram(13, .semibold))
                                .padding(.horizontal, 12).frame(height: 32).glassCapsule(interactive: true)
                        }
                        .buttonStyle(.plain)
                        .frame(maxWidth: .infinity, alignment: .trailing).padding(8)
                    }
                    PhotosPicker(selection: $avatarItem, matching: .images) {
                        ZStack(alignment: .bottomTrailing) {
                            AvatarView(url: account?.avatarUrl, name: account?.name ?? "G", size: 92)
                            Image(systemName: "camera.fill").font(.gram(14, .bold)).foregroundStyle(.white)
                                .frame(width: 32, height: 32).background(Theme.accent, in: Circle())
                        }
                    }
                    .buttonStyle(.plain)
                    .padding(.top, -56)
                    if let uploading { ProgressView(uploading).font(.footnote) }
                }
                .listRowBackground(Color.clear)
            }
            Section {
                TextField("Имя", text: $name)
                TextField("Ник", text: $username).textInputAutocapitalization(.never).autocorrectionDisabled()
                TextField("Должность или роль", text: $role)
            } footer: {
                Text("Ссылка на профиль: imlarp.xyz/u/\(username.isEmpty ? "ник" : username)")
            }
            Section {
                TextField("Пара слов о себе", text: $bio, axis: .vertical).lineLimit(2...6)
            } header: { Text("О себе") } footer: {
                Text("\(bio.count) / \(bioLimit)\(session.me?.isPremium == true ? "" : " · с Premium вдвое больше")")
                    .foregroundStyle(bio.count > bioLimit ? Theme.unread : Theme.muted)
            }
            Section("Статус") {
                HStack {
                    TextField("🙂", text: $statusEmoji).frame(width: 44).multilineTextAlignment(.center)
                    TextField("Чем вы сейчас заняты", text: $statusText)
                }
            }
            Section("Подробнее") {
                TextField("Город", text: $location)
                TextField("Организация", text: $organization)
                TextField("Адрес TON", text: $wallet).textInputAutocapitalization(.never).autocorrectionDisabled()
                TextField("Теги через пробел", text: $tags, axis: .vertical)
                    .textInputAutocapitalization(.never).autocorrectionDisabled()
                Toggle("День рождения", isOn: $hasBirthday)
                if hasBirthday {
                    DatePicker("Дата", selection: $birthday, in: ...Date(), displayedComponents: .date)
                        .environment(\.locale, Locale(identifier: "ru_RU"))
                }
            }
            Section {
                NavigationLink {
                    ProfileCommunityPicker(selected: $displayed, limit: account?.isPremium == true ? 6 : 3)
                } label: {
                    LabeledContent("Сообщества в профиле", value: "\(displayed.count)")
                }.disabled(!loaded)
            }
            let aliases = (account?.ownedUsernames ?? []).filter { $0 != account?.username }
            if !aliases.isEmpty {
                Section("Показывать дополнительные ники") {
                    ForEach(aliases, id: \.self) { handle in
                        Toggle("@" + handle, isOn: Binding(get: { handles.contains(handle) }, set: { enabled in
                            handles.removeAll { $0 == handle }
                            if enabled { handles.append(handle) }
                        }))
                    }
                }
            }
            Section("Музыка профиля") {
                TextField("Название трека", text: $track)
                TextField("Исполнитель", text: $artist)
                TextField("Прямая ссылка на аудио", text: $songURL).keyboardType(.URL)
                    .textInputAutocapitalization(.never).autocorrectionDisabled()
            }
            Section("Контакты") {
                TextField("Сайт (https://…)", text: $website).keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                TextField("Telegram (@ник или ссылка)", text: $telegram).textInputAutocapitalization(.never).autocorrectionDisabled()
                TextField("GitHub (ник или ссылка)", text: $github).textInputAutocapitalization(.never).autocorrectionDisabled()
            }
            Section {
                ForEach($links) { $link in
                    VStack(spacing: 6) {
                        TextField("Название", text: $link.title)
                        TextField("https://…", text: $link.url).keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                            .foregroundStyle(Theme.accent)
                    }
                }
                .onDelete { links.remove(atOffsets: $0) }
                if links.count < (account?.isPremium == true ? 12 : 6) {
                    Button { links.append(EditableLink(title: "", url: "")) } label: { Label("Добавить ссылку", systemImage: "plus") }
                }
            } header: { Text("Ссылки") } footer: { Text("Смахните ссылку влево, чтобы убрать её.") }
            Section {
                NavigationLink { AppearanceView() } label: { Label("Оформление профиля", systemImage: "paintpalette") }
            }
            if let problem { Section { Text(problem).foregroundStyle(Theme.unread) } }
        }
        .scrollContentBackground(.hidden)
        .background(Theme.canvas)
        .navigationTitle("Профиль")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button { Task { await save() } } label: {
                    if saving { ProgressView() } else { Text("Сохранить").bold() }
                }
                .disabled(!loaded || saving || username.isEmpty || name.isEmpty || bio.count > bioLimit && bio != account?.bio)
            }
        }
        .onChange(of: avatarItem) { _, item in if let item { Task { await upload(item, to: "/api/users/me/avatar", label: "Загружаем фото…") } } }
        .onChange(of: coverItem) { _, item in if let item { Task { await upload(item, to: "/api/users/me/cover", label: "Загружаем обложку…") } } }
        .task { await fill() }
    }

    private func fill() async {
        guard !loaded else { return }
        if let fresh = try? await API.shared.get("/api/users/me", as: User.self) { session.me = fresh }
        let me = session.me
        displayed = me?.displayedCommunities ?? []
        initialDisplay = displayed
        name = me?.displayName ?? ""
        username = me?.username ?? ""
        bio = me?.bio ?? ""
        role = me?.roleTitle ?? ""
        location = me?.location ?? ""
        organization = me?.organization ?? ""
        wallet = me?.tonWallet ?? ""
        tags = (me?.extraTags ?? []).map { "#" + $0 }.joined(separator: " ")
        handles = me?.relatedUsernames ?? []
        track = me?.profileSongTitle ?? ""
        artist = me?.profileSongArtist ?? ""
        songURL = me?.profileSongUrl ?? ""
        website = me?.websiteUrl ?? ""
        telegram = me?.telegramUrl ?? ""
        github = me?.githubUrl ?? ""
        links = (me?.profileLinks ?? []).map { EditableLink(title: $0.title ?? "", url: $0.url) }
        statusEmoji = me?.statusEmoji ?? ""
        statusText = me?.statusText ?? ""
        if let day = me?.birthday, let date = Self.dayFormatter.date(from: String(day.prefix(10))) {
            hasBirthday = true
            birthday = date
        }
        loaded = true
    }

    private static let dayFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.dateFormat = "yyyy-MM-dd"
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = .current
        return formatter
    }()

    /// The API takes only http(s) links; a bare handle becomes its site's address.
    private func link(_ text: String, base: String? = nil) -> String {
        let value = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if value.isEmpty || value.hasPrefix("http://") || value.hasPrefix("https://") { return value }
        if let base, !value.contains(".") { return base + value.replacingOccurrences(of: "@", with: "") }
        return "https://" + value
    }

    private func save() async {
        saving = true
        defer { saving = false }
        var update = ProfileUpdate()
        update.displayName = name.trimmingCharacters(in: .whitespaces)
        update.username = username.trimmingCharacters(in: .whitespaces).lowercased()
        if bio != session.me?.bio { update.bio = bio }
        update.roleTitle = role
        update.location = location
        update.websiteUrl = link(website)
        update.telegramUrl = link(telegram, base: "https://t.me/")
        update.githubUrl = link(github, base: "https://github.com/")
        let me = session.me
        let date = hasBirthday ? Self.dayFormatter.string(from: birthday) : nil
        if date != me?.birthday { update.birthday = OptionalText(value: date) }
        let tokens = tags.lowercased().split { $0.isWhitespace || $0 == "," }
            .map { String($0.drop(while: { $0 == "#" || $0 == "@" })) }.filter { !$0.isEmpty }
        let unique = tokens.reduce(into: [String]()) { if !$0.contains($1) { $0.append($1) } }
        if unique.count > 10 || unique.contains(where: { $0.count > 24 }) {
            problem = "Можно указать до 10 тегов по 24 символа."
            return
        }
        if unique != (me?.extraTags ?? []) { update.extraTags = unique }
        if organization != (me?.organization ?? "") { update.organization = organization }
        if wallet != (me?.tonWallet ?? "") { update.tonWallet = wallet }
        if handles != (me?.relatedUsernames ?? []) { update.relatedUsernames = handles }
        if track != (me?.profileSongTitle ?? "") { update.profileSongTitle = track }
        if artist != (me?.profileSongArtist ?? "") { update.profileSongArtist = artist }
        if songURL != (me?.profileSongUrl ?? "") { update.profileSongUrl = songURL.hasPrefix("/") ? songURL : link(songURL) }
        if initialDisplay != displayed { update.featuredCommunitySlugs = displayed }
        let cleanedLinks = links
            .filter { !$0.url.trimmingCharacters(in: .whitespaces).isEmpty }
            .map { ProfileLinkItem(url: link($0.url), title: $0.title.trimmingCharacters(in: .whitespaces)) }
        if cleanedLinks != (me?.profileLinks ?? []) { update.profileLinks = cleanedLinks }
        do {
            session.me = try await API.shared.patch("/api/users/me", update, as: User.self)
            if statusEmoji != (session.me?.statusEmoji ?? "") || statusText != (session.me?.statusText ?? "") {
                _ = try await API.shared.patch("/api/users/me/settings", StatusUpdate(statusEmoji: statusEmoji, statusText: statusText), as: Ignored.self)
                session.me?.statusEmoji = statusEmoji
                session.me?.statusText = statusText
            }
            dismiss()
        } catch {
            problem = error.localizedDescription
        }
    }

    private func upload(_ item: PhotosPickerItem, to path: String, label: String) async {
        uploading = label
        defer { uploading = nil; avatarItem = nil; coverItem = nil }
        do {
            guard let raw = try await item.loadTransferable(type: Data.self) else { return }
            let data = UIImage(data: raw)?.jpegData(compressionQuality: 0.88) ?? raw
            session.me = try await API.shared.upload(path, file: data, name: "image.jpg", mime: "image/jpeg", as: User.self)
        } catch {
            problem = error.localizedDescription
        }
    }
}

/// «Оформление»: the website's look editor — colour, face and effect of the name, plate, avatar
/// ring, card frame and texture, weather, layout, icons, tint and level colour — with a live
/// preview of the card. Colour, face and effect are Premium's, as on the website.
struct AppearanceView: View {
    @EnvironmentObject private var session: Session
    @Environment(\.dismiss) private var dismiss
    @State private var look = ProfileUpdate()
    @State private var custom = false
    @State private var start: Color = .pink
    @State private var end: Color = .purple
    private var customTheme: ProfileTheme? {
        custom ? ProfileTheme(slug: "custom", label: "Свой градиент", from: start, to: end, accent: end) : nil
    }

    private func hex(_ value: Color) -> String {
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0
        UIColor(value).getRed(&r, green: &g, blue: &b, alpha: nil)
        let bytes = [r, g, b].map { Int((min(1, max(0, $0)) * 255).rounded()) }
        return String(format: "#%02x%02x%02x", bytes[0], bytes[1], bytes[2])
    }
    @State private var saving = false
    @State private var problem: String?
    @State private var loaded = false

    private var me: User? { session.me }
    private var premium: Bool { me?.isPremium == true }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                preview
                if !premium {
                    Label("Цвет, шрифт и эффект имени — с GRAM Premium. Выбранное раньше продолжает работать.", systemImage: "star.circle.fill")
                        .font(.gram(13)).foregroundStyle(Theme.muted)
                        .padding(12).background(Theme.surface, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
                section("Цвет профиля") {
                    ForEach(Looks.themes, id: \.slug) { theme in
                        let locked = isLocked("profile_color", theme.slug, current: me?.profileColor, free: "default")
                        Button { look.profileColor = theme.slug; custom = false } label: {
                            Circle().fill(LinearGradient(colors: [theme.from, theme.to], startPoint: .topLeading, endPoint: .bottomTrailing))
                                .frame(width: 40, height: 40)
                                .overlay(Circle().stroke(.white, lineWidth: !custom && (look.profileColor ?? "default") == theme.slug ? 3 : 0).padding(-4))
                                .overlay { if locked { Image(systemName: "lock.fill").font(.gram(13)).foregroundStyle(.black.opacity(0.6)) } }
                                .padding(4)
                        }
                        .buttonStyle(.plain).disabled(locked)
                        .accessibilityLabel(theme.label)
                    }
                }
                VStack(spacing: 10) {
                    Toggle("Свой градиент", isOn: $custom)
                        .disabled(!premium && Looks.custom(me?.themeFrom, me?.themeTo) == nil)
                    if custom {
                        HStack(spacing: 18) {
                            ColorPicker("Начало", selection: $start, supportsOpacity: false)
                            ColorPicker("Конец", selection: $end, supportsOpacity: false)
                        }.disabled(!premium)
                    }
                }.font(.subheadline).padding(14).background(Theme.surface, in: RoundedRectangle(cornerRadius: 16))
                section("Шрифт имени") {
                    ForEach(Looks.fonts) { option in
                        let locked = isLocked("name_font", option.slug, current: me?.nameFont, free: "default")
                        chip(selected: (look.nameFont ?? "default") == option.slug, locked: locked) {
                            look.nameFont = option.slug
                        } content: {
                            VStack(spacing: 2) {
                                Text("Имя").font(Looks.nameFont(option.slug, size: 18, weight: .bold))
                                Text(option.label).font(.gram(11)).foregroundStyle(Theme.muted)
                            }
                        }
                    }
                }
                section("Эффект имени") {
                    ForEach(Looks.effects) { option in
                        let locked = isLocked("name_effect", option.slug, current: me?.nameEffect, free: "none")
                        chip(selected: (look.nameEffect ?? "none") == option.slug, locked: locked) {
                            look.nameEffect = option.slug
                        } content: {
                            VStack(spacing: 2) {
                                StyledName(text: "Имя", color: look.profileColor, font: look.nameFont, effect: option.slug, size: 17, weight: .bold)
                                Text(option.label).font(.gram(11)).foregroundStyle(Theme.muted)
                            }
                        }
                    }
                }
                marksPicker
                textChips("Табличка имени", Looks.plates, field: "name_plate", current: me?.namePlate, selection: $look.namePlate, fallback: "none")
                section("Кольцо аватара") {
                    ForEach(Looks.rings) { option in
                        chip(selected: (look.avatarRing ?? "none") == option.slug, locked: isLocked("avatar_ring", option.slug, current: me?.avatarRing, free: "none")) {
                            look.avatarRing = option.slug
                        } content: {
                            VStack(spacing: 4) {
                                RingedAvatar(url: me?.avatarUrl, name: me?.name ?? "G", size: 40, ring: option.slug, color: look.profileColor)
                                Text(option.label).font(.gram(11)).foregroundStyle(Theme.muted)
                            }
                        }
                    }
                }
                section("Украшение аватара") {
                    ForEach(Looks.decorations) { option in
                        let locked = isLocked("profile_decoration", option.slug, current: me?.profileDecoration, free: "none")
                        chip(selected: (look.profileDecoration ?? "none") == option.slug, locked: locked) {
                            look.profileDecoration = option.slug
                        } content: {
                            VStack(spacing: 6) {
                                RingedAvatar(url: me?.avatarUrl, name: me?.name ?? "G", size: 40, decoration: option.slug)
                                Text(option.label).font(.gram(11)).foregroundStyle(Theme.muted)
                            }.padding(.top, 6)
                        }
                    }
                }
                section("Рамка карточки") {
                    ForEach(Looks.frames) { option in
                        chip(selected: (look.cardFrame ?? "none") == option.slug, locked: isLocked("card_frame", option.slug, current: me?.cardFrame, free: "none")) {
                            look.cardFrame = option.slug
                        } content: {
                            VStack(spacing: 4) {
                                Theme.tile.frame(width: 64, height: 44).modifier(CardFrame(slug: option.slug, radius: 10))
                                Text(option.label).font(.gram(11)).foregroundStyle(Theme.muted)
                            }
                        }
                    }
                }
                section("Узор карточки") {
                    ForEach(Looks.patterns) { option in
                        chip(selected: (look.cardPattern ?? "none") == option.slug, locked: isLocked("card_pattern", option.slug, current: me?.cardPattern, free: "none")) {
                            look.cardPattern = option.slug
                        } content: {
                            VStack(spacing: 4) {
                                ZStack { Theme.tile; CardPattern(slug: option.slug) }
                                    .frame(width: 64, height: 44).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                                Text(option.label).font(.gram(11)).foregroundStyle(Theme.muted)
                            }
                        }
                    }
                }
                textChips("Погода на странице", Looks.ambient, field: "profile_effect", current: me?.profileEffect, selection: $look.profileEffect, fallback: "none")
                textChips("След за курсором (на сайте)", Looks.trails, field: "profile_trail", current: me?.profileTrail, selection: $look.profileTrail, fallback: "none")
                textChips("Макет профиля", Looks.layouts, field: "profile_layout", current: me?.profileLayout, selection: $look.profileLayout, fallback: "classic")
                textChips("Иконки", Looks.iconStyles, field: "profile_icons", current: me?.profileIcons, selection: $look.profileIcons, fallback: "color")
                textChips("Подсветка", Looks.tints, field: "profile_tint", current: me?.profileTint, selection: $look.profileTint, fallback: "none")
                section("Цвет уровня") {
                    ForEach(Looks.levelColors, id: \.slug) { color in
                        let locked = isLocked("level_color", color.slug, current: me?.levelColor, free: "violet")
                        Button { look.levelColor = color.slug } label: {
                            LevelShield(level: max(me?.ratingLevel ?? 1, 1), color: color.slug)
                                .scaleEffect(1.3)
                                .frame(width: 44, height: 44)
                                .background(Circle().stroke(.white, lineWidth: (look.levelColor ?? "violet") == color.slug ? 2 : 0))
                        }
                        .buttonStyle(.plain).disabled(locked).opacity(locked ? 0.45 : 1)
                    }
                }
                if let problem { Text(problem).foregroundStyle(Theme.unread).font(.footnote) }
                TabBarClearance()
            }
            .padding(16)
        }
        .background(Theme.canvas)
        .navigationTitle("Оформление")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button { Task { await save() } } label: {
                    if saving { ProgressView() } else { Text("Сохранить").bold() }
                }
                .disabled(saving || !loaded)
            }
        }
        .task { await fill() }
    }

    private var preview: some View {
        let theme = customTheme ?? Looks.theme(look.profileColor)
        let accent = theme.isDefault ? Theme.accent : theme.accent
        return VStack(spacing: 0) {
            ZStack {
                if let cover = API.shared.media(me?.coverUrl) {
                    AsyncImage(url: cover) { phase in
                        if let image = phase.image { image.resizable().scaledToFill() } else { Color(hex: 0x0d0d11) }
                    }
                } else {
                    RadialGradient(colors: [(theme.isDefault ? Color(hex: 0x1f3a63) : theme.to), Color(hex: 0x0d0d11)], center: UnitPoint(x: 0.7, y: 0.2), startRadius: 0, endRadius: 220)
                }
                CardPattern(slug: look.cardPattern)
                if look.profileTint == "strip" { LinearGradient(colors: [accent.opacity(0.55), .clear], startPoint: .top, endPoint: .bottom) }
                AmbientEffect(kind: look.profileEffect)
            }
            .frame(height: 110).clipped()
            VStack(spacing: 6) {
                RingedAvatar(url: me?.avatarUrl, name: me?.name ?? "G", size: 76, ring: look.avatarRing, color: look.profileColor, online: true, decoration: look.profileDecoration, customAccent: accent)
                    .background(Circle().fill(Theme.canvas).padding(-3))
                    .padding(.top, -44)
                HStack(spacing: 6) {
                    StyledName(text: me?.name ?? "Имя", color: look.profileColor, font: look.nameFont, effect: look.nameEffect, size: 24, weight: .heavy, overrideTheme: theme)
                    NameMarks(marks: look.nameMarks, size: 20)
                    if let level = me?.ratingLevel, level > 0 { LevelShield(level: level, color: look.levelColor) }
                }
                .padding(.horizontal, look.namePlate == "plate" ? 12 : 0).padding(.vertical, look.namePlate == "plate" ? 4 : 0)
                .background { if look.namePlate == "plate" { Capsule().fill(accent.opacity(0.18)) } }
                .overlay(alignment: .bottom) {
                    if look.namePlate == "line" {
                        Capsule().fill(LinearGradient(colors: [theme.from, theme.to], startPoint: .leading, endPoint: .trailing)).frame(height: 3).offset(y: 5)
                    }
                }
                Text("в сети").font(.gram(13)).foregroundStyle(theme.isDefault ? Theme.online : accent)
            }
            .padding(.bottom, 16)
        }
        .frame(maxWidth: .infinity)
        .background(look.profileTint == "card" ? AnyShapeStyle(accent.opacity(0.12)) : AnyShapeStyle(Theme.surface))
        .modifier(CardFrame(slug: look.cardFrame))
        .animation(.snappy, value: look.cardFrame)
    }

    /// The website's «Значки у имени»: up to seven, in the order they were picked.
    private var marksPicker: some View {
        let chosen = look.nameMarks ?? []
        let limit = premium ? NameMarkCatalog.limit : 3
        return VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("ЗНАЧКИ У ИМЕНИ").font(.gram(12, .semibold)).foregroundStyle(Theme.muted)
                Spacer()
                Text("\(chosen.count) / \(max(chosen.count, limit))").font(.gram(12, .semibold)).foregroundStyle(Theme.muted)
            }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 6), count: 7), spacing: 6) {
                ForEach(NameMarkCatalog.all, id: \.slug) { mark in
                    let on = chosen.contains(mark.slug)
                    let mayKeep = Set(chosen + [mark.slug]).isSubset(of: Set(me?.nameMarks ?? []))
                    let locked = !on && chosen.count >= limit && !mayKeep
                    Button {
                        var next = chosen
                        if on { next.removeAll { $0 == mark.slug } } else if next.count < NameMarkCatalog.limit { next.append(mark.slug) }
                        look.nameMarks = next
                    } label: {
                        Image("mark_\(mark.slug)").resizable().scaledToFit().frame(width: 28, height: 28)
                            .padding(6)
                            .background(on ? Theme.accent.opacity(0.22) : Theme.surface, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(on ? Theme.accent : .clear, lineWidth: 1.5))
                    }
                    .buttonStyle(.plain)
                    .disabled(locked).opacity(locked ? 0.4 : 1)
                    .overlay(alignment: .topTrailing) {
                        if let i = chosen.firstIndex(of: mark.slug) {
                            Text("\(i + 1)").font(.gram(9, .bold)).foregroundStyle(.white)
                                .frame(width: 14, height: 14).background(Theme.accent, in: Circle()).offset(x: 2, y: -2)
                        }
                    }
                    .accessibilityLabel(mark.label)
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
        }
    }

    private func section<Content: View>(_ title: String, @ViewBuilder _ content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title.uppercased()).font(.gram(12, .semibold)).foregroundStyle(Theme.muted)
            ScrollView(.horizontal) {
                HStack(spacing: 8) { content() }.padding(.vertical, 4).padding(.horizontal, 2)
            }
            .scrollIndicators(.hidden)
        }
    }

    private func chip<Content: View>(selected: Bool, locked: Bool, action: @escaping () -> Void, @ViewBuilder content: () -> Content) -> some View {
        Button(action: action) {
            content()
                .padding(.horizontal, 10).padding(.vertical, 8)
                .frame(minWidth: 70)
                .background(Theme.surface, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(selected ? Theme.accent : .clear, lineWidth: 2))
                .overlay(alignment: .topTrailing) {
                    if locked { Image(systemName: "lock.fill").font(.gram(10)).foregroundStyle(Theme.muted).padding(5) }
                }
                .opacity(locked ? 0.55 : 1)
        }
        .buttonStyle(.plain)
        .disabled(locked)
    }

    private func textChips(_ title: String, _ options: [LookOption], field: String, current: String?, selection: Binding<String?>, fallback: String) -> some View {
        section(title) {
            ForEach(options) { option in
                let selected = (selection.wrappedValue ?? fallback) == option.slug
                let locked = isLocked(field, option.slug, current: current, free: fallback)
                Button { selection.wrappedValue = option.slug } label: {
                    Text(option.label).font(.gram(14, .semibold))
                        .padding(.horizontal, 14).frame(height: 36)
                        .foregroundStyle(selected ? Color.black : Color.white)
                        .background(selected ? AnyShapeStyle(Color.white) : AnyShapeStyle(Theme.surface), in: Capsule())
                }
                .buttonStyle(.plain).disabled(locked).opacity(locked ? 0.45 : 1)
            }
        }
    }

    /// Premium's looks stay open to their current wearer and to a season-pass unlock.
    private func isLocked(_ field: String, _ slug: String, current: String?, free: String) -> Bool {
        if premium || slug == free || slug == (current ?? free) { return false }
        return !(me?.unlockedPassStyles ?? []).contains("\(field):\(slug)")
    }

    private func fill() async {
        guard !loaded else { return }
        if let fresh = try? await API.shared.get("/api/users/me", as: User.self) { session.me = fresh }
        let me = session.me
        if let theme = Looks.custom(me?.themeFrom, me?.themeTo) { custom = true; start = theme.from; end = theme.to }
        look = ProfileUpdate(
            profileDecoration: me?.profileDecoration ?? "none",
            profileColor: me?.profileColor ?? "default", nameFont: me?.nameFont ?? "default", nameEffect: me?.nameEffect ?? "none",
            profileEffect: me?.profileEffect ?? "none", profileTrail: me?.profileTrail ?? "none", profileLayout: me?.profileLayout ?? "classic",
            profileIcons: me?.profileIcons ?? "color", profileTint: me?.profileTint ?? "none", levelColor: me?.levelColor ?? "violet",
            avatarRing: me?.avatarRing ?? "none", cardFrame: me?.cardFrame ?? "none", cardPattern: me?.cardPattern ?? "none",
            namePlate: me?.namePlate ?? "none", nameMarks: me?.nameMarks ?? []
        )
        loaded = true
    }

    private func save() async {
        saving = true
        defer { saving = false }
        let me = session.me
        // Only what changed: an unchanged Premium look is not re-sent, so a lapsed subscription
        // does not make an unrelated change fail.
        var change = ProfileUpdate()
        if custom && premium {
            if hex(start) != me?.themeFrom?.lowercased() { change.themeFrom = OptionalText(value: hex(start)) }
            if hex(end) != me?.themeTo?.lowercased() { change.themeTo = OptionalText(value: hex(end)) }
        } else if !custom && (me?.themeFrom != nil || me?.themeTo != nil) {
            change.themeFrom = OptionalText(value: nil)
            change.themeTo = OptionalText(value: nil)
        }
        if look.profileDecoration != (me?.profileDecoration ?? "none") { change.profileDecoration = look.profileDecoration }
        if look.profileColor != (me?.profileColor ?? "default") { change.profileColor = look.profileColor }
        if look.nameFont != (me?.nameFont ?? "default") { change.nameFont = look.nameFont }
        if look.nameEffect != (me?.nameEffect ?? "none") { change.nameEffect = look.nameEffect }
        if look.profileEffect != (me?.profileEffect ?? "none") { change.profileEffect = look.profileEffect }
        if look.profileTrail != (me?.profileTrail ?? "none") { change.profileTrail = look.profileTrail }
        if look.profileLayout != (me?.profileLayout ?? "classic") { change.profileLayout = look.profileLayout }
        if look.profileIcons != (me?.profileIcons ?? "color") { change.profileIcons = look.profileIcons }
        if look.profileTint != (me?.profileTint ?? "none") { change.profileTint = look.profileTint }
        if look.levelColor != (me?.levelColor ?? "violet") { change.levelColor = look.levelColor }
        if look.avatarRing != (me?.avatarRing ?? "none") { change.avatarRing = look.avatarRing }
        if look.cardFrame != (me?.cardFrame ?? "none") { change.cardFrame = look.cardFrame }
        if look.cardPattern != (me?.cardPattern ?? "none") { change.cardPattern = look.cardPattern }
        if look.namePlate != (me?.namePlate ?? "none") { change.namePlate = look.namePlate }
        if (look.nameMarks ?? []) != (me?.nameMarks ?? []) { change.nameMarks = look.nameMarks ?? [] }
        do {
            session.me = try await API.shared.patch("/api/users/me", change, as: User.self)
            dismiss()
        } catch {
            problem = error.localizedDescription
        }
    }
}
