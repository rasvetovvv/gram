import SwiftUI

/// Settings pages wired to the website API, so a change here is the same change on imlarp.xyz.
enum SettingsRoute: Hashable {
    case account, privacy, notifications, devices, saved, gifts
}

// MARK: Account

struct ProfilePatch: Encodable {
    var displayName: String
    var username: String
    var bio: String
    var websiteUrl: String?
}

struct AccountEditView: View {
    @EnvironmentObject private var session: Session
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var username = ""
    @State private var bio = ""
    @State private var website = ""
    @State private var saving = false
    @State private var problem: String?

    var body: some View {
        Form {
            Section {
                TextField("Имя", text: $name)
                TextField("Ник", text: $username).textInputAutocapitalization(.never).autocorrectionDisabled()
            }
            Section("О себе") {
                TextField("Пара слов о себе", text: $bio, axis: .vertical).lineLimit(2...5)
            }
            Section("Сайт") {
                TextField("example.com", text: $website).keyboardType(.URL).textInputAutocapitalization(.never)
            }
            if let problem { Section { Text(problem).foregroundStyle(Theme.unread) } }
        }
        .scrollContentBackground(.hidden)
        .background(Theme.canvas)
        .navigationTitle("Аккаунт")
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button(saving ? "Сохраняем…" : "Сохранить") { Task { await save() } }.disabled(saving || username.isEmpty)
            }
        }
        .onAppear {
            name = session.me?.displayName ?? ""
            username = session.me?.username ?? ""
            bio = session.me?.bio ?? ""
            website = session.me?.websiteUrl ?? ""
        }
    }

    private func save() async {
        saving = true
        defer { saving = false }
        let patch = ProfilePatch(displayName: name, username: username.trimmingCharacters(in: .whitespaces).lowercased(),
                                 bio: bio, websiteUrl: website.isEmpty ? nil : website)
        do {
            session.me = try await API.shared.patch("/api/users/me", patch, as: User.self)
            dismiss()
        } catch {
            problem = error.localizedDescription
        }
    }
}

// MARK: Privacy

struct AccountSettings: Codable {
    var showOnline: Bool?
    var privateAccount: Bool?
    var whoCanMessage: String?
    var showBirthday: Bool?
    var acceptGifts: Bool?
    var ghostRead: Bool?
    var notifyLikes: Bool?
    var notifyComments: Bool?
    var notifyFollows: Bool?
    var notifyGifts: Bool?
    var notifyMessages: Bool?
    var notifyStars: Bool?
}

struct PrivacyRule: Codable, Hashable {
    var rule: String
    var audience: String
    var allow: [User]
    var deny: [User]
}

struct PrivacyRules: Codable { var rules: [PrivacyRule] }

struct PrivacyRuleUpdate: Encodable {
    var audience: String
    var allowIds: [String]
    var denyIds: [String]
}

struct RuleName: Identifiable {
    let key: String
    let title: String
    var id: String { key }
}

struct PrivacyView: View {
    @State private var settings = AccountSettings()
    @State private var rules: [String: PrivacyRule] = [:]
    @State private var problem: String?

    private let audienceRules = [RuleName(key: "PROFILE_PHOTO", title: "Фото профиля"), RuleName(key: "BIO", title: "О себе"), RuleName(key: "GIFTS", title: "Витрина подарков")]
    private let exceptionRules = [RuleName(key: "LAST_SEEN", title: "Время в сети"), RuleName(key: "BIRTHDAY", title: "День рождения"), RuleName(key: "MESSAGES", title: "Сообщения")]

    var body: some View {
        Form {
            Section {
                toggle("Показывать, когда я в сети", \.showOnline)
                toggle("Закрытый аккаунт", \.privateAccount)
                toggle("Показывать день рождения", \.showBirthday)
                toggle("Принимать подарки", \.acceptGifts)
                Picker("Кто может писать", selection: Binding(get: { settings.whoCanMessage ?? "everyone" },
                                                               set: { value in settings.whoCanMessage = value; Task { await save() } })) {
                    Text("Все").tag("everyone")
                    Text("На кого я подписан").tag("following")
                    Text("Никто").tag("nobody")
                }
            }
            Section {
                ForEach(audienceRules) { item in
                    Picker(item.title, selection: audience(for: item.key)) {
                        Text("Все").tag("everyone")
                        Text("На кого я подписан").tag("following")
                        Text("Никто").tag("nobody")
                    }
                }
            } header: {
                Text("Кто что видит")
            } footer: {
                Text("Те же правила, что в настройках сайта и Android-приложения.")
            }
            Section("Исключения") {
                ForEach(audienceRules + exceptionRules) { item in
                    NavigationLink {
                        ExceptionsView(key: item.key, title: item.title, rule: rules[item.key]) { updated in rules[item.key] = updated }
                    } label: {
                        HStack {
                            Text(item.title)
                            Spacer()
                            let count = (rules[item.key]?.allow.count ?? 0) + (rules[item.key]?.deny.count ?? 0)
                            if count > 0 { Text("\(count)").foregroundStyle(Theme.muted) }
                        }
                    }
                }
            }
            if let problem { Section { Text(problem).foregroundStyle(Theme.unread) } }
        }
        .scrollContentBackground(.hidden)
        .background(Theme.canvas)
        .navigationTitle("Конфиденциальность")
        .task { await load() }
    }

    private func toggle(_ title: String, _ key: WritableKeyPath<AccountSettings, Bool?>) -> some View {
        Toggle(title, isOn: Binding(get: { settings[keyPath: key] ?? true },
                                    set: { value in settings[keyPath: key] = value; Task { await save() } }))
    }

    private func audience(for key: String) -> Binding<String> {
        Binding(get: { rules[key]?.audience ?? "everyone" }, set: { value in
            Task {
                let current = rules[key]
                let update = PrivacyRuleUpdate(audience: value, allowIds: current?.allow.map(\.id) ?? [], denyIds: current?.deny.map(\.id) ?? [])
                do { rules[key] = try await API.shared.put("/api/users/me/privacy/\(key)", update, as: PrivacyRule.self) }
                catch { problem = error.localizedDescription }
            }
        })
    }

    private func load() async {
        do {
            settings = try await API.shared.get("/api/users/me/settings", as: AccountSettings.self)
            let list = try await API.shared.get("/api/users/me/privacy", as: PrivacyRules.self)
            rules = Dictionary(uniqueKeysWithValues: list.rules.map { ($0.rule, $0) })
        } catch { problem = error.localizedDescription }
    }

    private func save() async {
        do { settings = try await API.shared.patch("/api/users/me/settings", settings, as: AccountSettings.self) }
        catch { problem = error.localizedDescription }
    }
}

/// «Всегда» and «Никогда» people for one rule, added by username.
struct ExceptionsView: View {
    let key: String
    let title: String
    @State var rule: PrivacyRule?
    let changed: (PrivacyRule) -> Void
    @State private var handle = ""
    @State private var problem: String?

    var body: some View {
        Form {
            list("Всегда разрешать", people: rule?.allow ?? [], always: true)
            list("Никогда не разрешать", people: rule?.deny ?? [], always: false)
            if let problem { Section { Text(problem).foregroundStyle(Theme.unread) } }
        }
        .scrollContentBackground(.hidden)
        .background(Theme.canvas)
        .navigationTitle(title)
    }

    private func list(_ header: String, people: [User], always: Bool) -> some View {
        Section(header) {
            ForEach(people) { person in
                PersonRow(user: person)
                    .swipeActions { Button("Убрать", role: .destructive) { Task { await remove(person, always: always) } } }
            }
            HStack {
                TextField("@ник", text: $handle).textInputAutocapitalization(.never).autocorrectionDisabled()
                Button("Добавить") { Task { await add(always: always) } }.disabled(handle.isEmpty)
            }
        }
    }

    private func add(always: Bool) async {
        let name = handle.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: "@", with: "")
        do {
            let person = try await API.shared.get("/api/users/\(name)", as: User.self)
            var allow = rule?.allow ?? [], deny = rule?.deny ?? []
            allow.removeAll { $0.id == person.id }
            deny.removeAll { $0.id == person.id }
            if always { allow.append(person) } else { deny.append(person) }
            try await save(allow: allow, deny: deny)
            handle = ""
        } catch { problem = error.localizedDescription }
    }

    private func remove(_ person: User, always: Bool) async {
        var allow = rule?.allow ?? [], deny = rule?.deny ?? []
        allow.removeAll { $0.id == person.id }
        deny.removeAll { $0.id == person.id }
        do { try await save(allow: allow, deny: deny) } catch { problem = error.localizedDescription }
    }

    private func save(allow: [User], deny: [User]) async throws {
        let update = PrivacyRuleUpdate(audience: rule?.audience ?? "everyone", allowIds: allow.map(\.id), denyIds: deny.map(\.id))
        let saved = try await API.shared.put("/api/users/me/privacy/\(key)", update, as: PrivacyRule.self)
        rule = saved
        changed(saved)
    }
}

// MARK: Notifications

struct NotificationSettingsView: View {
    @State private var settings = AccountSettings()
    @State private var problem: String?

    var body: some View {
        Form {
            Section("Что присылать") {
                toggle("Сообщения", \.notifyMessages)
                toggle("Лайки", \.notifyLikes)
                toggle("Комментарии", \.notifyComments)
                toggle("Подписчики", \.notifyFollows)
                toggle("Подарки", \.notifyGifts)
                toggle("Звёзды", \.notifyStars)
            }
            if let problem { Section { Text(problem).foregroundStyle(Theme.unread) } }
        }
        .scrollContentBackground(.hidden)
        .background(Theme.canvas)
        .navigationTitle("Уведомления и звуки")
        .task {
            do { settings = try await API.shared.get("/api/users/me/settings", as: AccountSettings.self) }
            catch { problem = error.localizedDescription }
        }
    }

    private func toggle(_ title: String, _ key: WritableKeyPath<AccountSettings, Bool?>) -> some View {
        Toggle(title, isOn: Binding(get: { settings[keyPath: key] ?? true }, set: { value in
            settings[keyPath: key] = value
            Task {
                do { settings = try await API.shared.patch("/api/users/me/settings", settings, as: AccountSettings.self) }
                catch { problem = error.localizedDescription }
            }
        }))
    }
}

// MARK: Devices

struct SessionInfo: Codable, Identifiable {
    let id: String
    var createdAt: String?
    var userAgent: String?
    var ipAddress: String?
    var current: Bool?
}

struct DevicesView: View {
    @State private var sessions: [SessionInfo] = []
    @State private var problem: String?

    var body: some View {
        List {
            Section("Сеансы") {
                ForEach(sessions) { item in
                    VStack(alignment: .leading, spacing: 3) {
                        HStack {
                            Text(device(item.userAgent)).font(.system(size: 16, weight: .semibold))
                            if item.current == true { Text("это устройство").font(.caption).foregroundStyle(Theme.accent) }
                        }
                        Text("Вход \(DateText.short(item.createdAt))").font(.footnote).foregroundStyle(Theme.muted)
                    }
                    .swipeActions {
                        if item.current != true {
                            Button("Завершить", role: .destructive) { Task { await revoke(item.id) } }
                        }
                    }
                }
            }
            if sessions.contains(where: { $0.current != true }) {
                Button("Завершить все другие сеансы", role: .destructive) { Task { await revokeOthers() } }
            }
            if let problem { Text(problem).foregroundStyle(Theme.unread) }
        }
        .scrollContentBackground(.hidden)
        .background(Theme.canvas)
        .navigationTitle("Устройства и безопасность")
        .task { await load() }
    }

    private func device(_ agent: String?) -> String {
        guard let agent else { return "Неизвестное устройство" }
        if agent.contains("GRAM-iOS") { return "GRAM для iPhone" }
        if agent.contains("Android") { return "GRAM для Android" }
        if agent.contains("iPhone") { return "Safari на iPhone" }
        if agent.contains("Windows") { return "Браузер на Windows" }
        if agent.contains("Mac OS") { return "Браузер на Mac" }
        return "Браузер"
    }

    private func load() async {
        do { sessions = try await API.shared.get("/api/auth/sessions", as: [SessionInfo].self) }
        catch { problem = error.localizedDescription }
    }

    private func revoke(_ id: String) async {
        do { try await API.shared.delete("/api/auth/sessions/\(id)"); await load() }
        catch { problem = error.localizedDescription }
    }

    private func revokeOthers() async {
        do { try await API.shared.delete("/api/auth/sessions"); await load() }
        catch { problem = error.localizedDescription }
    }
}

/// «Подарки»: the whole collection, as the website's gifts page and the Android showcase.
struct GiftsView: View {
    let username: String
    var title = "Подарки"
    @State private var gifts: [GiftSummary] = []
    @State private var loaded = false
    @State private var opened: GiftSummary?

    var body: some View {
        ScrollView {
            if loaded && gifts.isEmpty {
                Text("Подарков пока нет.").foregroundStyle(Theme.muted).padding(32)
            }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 3), spacing: 8) {
                ForEach(gifts) { gift in
                    Button { opened = gift } label: { GiftTile(gift: gift) }.buttonStyle(.plain)
                }
            }
            .padding(16)
        }
        .background(Theme.canvas)
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
        .sheet(item: $opened) { gift in
            GiftSheet(gift: gift).presentationDetents([.medium]).preferredColorScheme(.dark)
        }
        .task {
            gifts = (try? await API.shared.get("/api/gifts?owner=\(username)", as: [GiftSummary].self)) ?? gifts
            loaded = true
        }
    }
}

/// A gift opened from a grid: its art on the backdrop, its name, number and the note it came with.
struct GiftSheet: View {
    let gift: GiftSummary
    var body: some View {
        VStack(spacing: 12) {
            GiftTile(gift: gift).frame(width: 160)
            Text(gift.name ?? "Подарок").font(.system(size: 22, weight: .bold))
            if let serial = gift.serialNumber {
                Text("#\(serial)").font(.system(size: 15, weight: .semibold)).foregroundStyle(Theme.muted)
            }
            if let model = gift.modelName, !model.isEmpty {
                Text("Модель: \(model)").font(.system(size: 15)).foregroundStyle(Theme.muted)
            }
            if let note = gift.message, !note.isEmpty {
                Text("«\(note)»").font(.system(size: 15)).multilineTextAlignment(.center).padding(.horizontal, 24)
            }
            ShareLink(item: API.shared.url("/gift/\(gift.slug ?? gift.id)")) {
                Label("Поделиться", systemImage: "square.and.arrow.up")
                    .font(.system(size: 15, weight: .semibold))
                    .padding(.horizontal, 18).frame(height: 42)
                    .glassCapsule(interactive: true)
            }
            .buttonStyle(.plain)
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Theme.canvas)
    }
}
