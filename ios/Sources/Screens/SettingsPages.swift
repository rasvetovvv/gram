import SwiftUI

/// Settings pages wired to the website API, so a change here is the same change on imlarp.xyz.
enum SettingsRoute: Hashable {
    case account, appearance, privacy, notifications, devices, saved, gifts, stars, premium, shop, folders, chatDesign
}

// MARK: Privacy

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

@MainActor
private final class AccountPreferences: ObservableObject {
    @Published var settings = AccountSettings()
    @Published var rules: [String: PrivacyRule] = [:]
    @Published var busy = false
    @Published var loaded = false
    @Published var problem: String?

    func load(privacy: Bool) async {
        guard !busy else { return }
        busy = true
        problem = nil
        defer { busy = false }
        do {
            let profile = try await API.shared.get("/api/users/me/settings", as: AccountSettings.self)
            if privacy {
                let page = try await API.shared.get("/api/users/me/privacy", as: PrivacyRules.self)
                rules = Dictionary(page.rules.map { ($0.rule, $0) }, uniquingKeysWith: { _, last in last })
            }
            settings = profile
            synchronizeRules()
            loaded = true
        } catch { if !Task.isCancelled { problem = error.localizedDescription } }
    }

    private func synchronizeRules() {
        rules["LAST_SEEN"]?.audience = settings.showOnline == false ? "nobody" : "everyone"
        rules["BIRTHDAY"]?.audience = settings.showBirthday == false ? "nobody" : "everyone"
        rules["MESSAGES"]?.audience = settings.whoCanMessage ?? "everyone"
    }

    func value<T>(_ key: WritableKeyPath<AccountSettings, T?>, fallback: T) -> Binding<T> {
        Binding(get: { self.settings[keyPath: key] ?? fallback }, set: { value in
            guard !self.busy && self.loaded else { return }
            let previous = self.settings
            self.settings[keyPath: key] = value
            let patch = AccountSettings.change(key, to: value)
            self.busy = true
            self.problem = nil
            Task {
                defer { self.busy = false }
                do {
                    self.settings = try await API.shared.patch("/api/users/me/settings", patch, as: AccountSettings.self)
                    self.synchronizeRules()
                } catch {
                    self.settings = previous
                    self.problem = error.localizedDescription
                }
            }
        })
    }

    func audience(_ key: String) -> Binding<String> {
        Binding(get: { self.rules[key]?.audience ?? "everyone" }, set: { value in
            guard !self.busy, let current = self.rules[key] else { return }
            self.busy = true
            self.problem = nil
            self.rules[key]?.audience = value
            Task {
                defer { self.busy = false }
                do {
                    let list = try await API.shared.get("/api/users/me/privacy", as: PrivacyRules.self)
                    guard let fresh = list.rules.first(where: { $0.rule == key }) else { throw URLError(.badServerResponse) }
                    let change = PrivacyRuleUpdate(audience: value, allowIds: fresh.allow.map(\.id), denyIds: fresh.deny.map(\.id))
                    self.rules[key] = try await API.shared.put("/api/users/me/privacy/\(key)", change, as: PrivacyRule.self)
                } catch {
                    self.rules[key] = current
                    self.problem = error.localizedDescription
                }
            }
        })
    }
}

struct PrivacyView: View {
    @StateObject private var prefs = AccountPreferences()
    private let audienceRules = [RuleName(key: "PROFILE_PHOTO", title: "Фото профиля"), RuleName(key: "BIO", title: "О себе"), RuleName(key: "GIFTS", title: "Витрина подарков")]
    private let exceptionRules = [RuleName(key: "LAST_SEEN", title: "Время в сети"), RuleName(key: "BIRTHDAY", title: "День рождения"), RuleName(key: "MESSAGES", title: "Сообщения")]

    var body: some View {
        Form {
            if prefs.loaded {
                Section("Профиль") {
                    Toggle("Закрытый аккаунт", isOn: prefs.value(\.privateAccount, fallback: false))
                    Toggle("Время в сети", isOn: prefs.value(\.showOnline, fallback: true))
                    Toggle("День рождения", isOn: prefs.value(\.showBirthday, fallback: true))
                    Toggle("Баланс звёзд", isOn: prefs.value(\.showBalance, fallback: true))
                    ForEach(audienceRules) { item in
                        access(item.title, selection: prefs.audience(item.key)).disabled(prefs.rules[item.key] == nil)
                    }
                }
                Section("Публикации") {
                    Toggle("Стена", isOn: prefs.value(\.wallEnabled, fallback: true))
                    if prefs.settings.wallEnabled != false {
                        access("Записи на стене", selection: prefs.value(\.wallAccess, fallback: "everyone"), followers: true)
                    }
                    access("Комментарии", selection: prefs.value(\.commentAccess, fallback: "everyone"), followers: true)
                }
                Section("Общение") {
                    access("Кто может писать", selection: prefs.value(\.whoCanMessage, fallback: "everyone"))
                    access("Приглашения в группы", selection: prefs.value(\.whoCanAddToGroups, fallback: "everyone"))
                    Toggle("Принимать подарки", isOn: prefs.value(\.acceptGifts, fallback: true))
                    Toggle("Принимать юзернеймы", isOn: prefs.value(\.acceptUsernames, fallback: true))
                }
                Section("Исключения") {
                    ForEach(audienceRules + exceptionRules) { item in
                        if let rule = prefs.rules[item.key] {
                            NavigationLink {
                                ExceptionsView(key: item.key, title: item.title, rule: rule) { saved in prefs.rules[item.key] = saved }
                            } label: {
                                HStack {
                                    Text(item.title)
                                    Spacer()
                                    let count = rule.allow.count + rule.deny.count
                                    if count > 0 { Text("\(count)").foregroundStyle(Theme.muted) }
                                }
                            }
                        }
                    }
                }
                Section {
                    Toggle("Читать без отметки", isOn: prefs.value(\.ghostRead, fallback: false))
                    Toggle("Смотреть истории незаметно", isOn: prefs.value(\.ghostStories, fallback: false))
                } header: {
                    Text("GRAM Premium")
                } footer: {
                    Text("Эти функции требуют Premium. После отключения скрытого чтения собеседники увидят отметки о прочтении.")
                }
            } else if prefs.busy { ProgressView() }
            else { Button("Загрузить заново") { Task { await prefs.load(privacy: true) } } }
        }
        .disabled(prefs.busy)
        .scrollContentBackground(.hidden)
        .background(Theme.canvas)
        .navigationTitle("Конфиденциальность")
        .navigationBarTitleDisplayMode(.inline)
        .task { await prefs.load(privacy: true) }
        .refreshable { await prefs.load(privacy: true) }
        .alert("Настройки", isPresented: Binding(get: { prefs.problem != nil }, set: { if !$0 { prefs.problem = nil } })) {
            Button("OK", role: .cancel) {}
        } message: { Text(prefs.problem ?? "") }
    }

    private func access(_ title: String, selection: Binding<String>, followers: Bool = false) -> some View {
        Picker(title, selection: selection) {
            Text("Все").tag("everyone")
            if followers { Text("Подписчики").tag("followers") }
            else { Text("Мои подписки").tag("following") }
            Text("Никто").tag("nobody")
        }
    }
}

/// «Всегда» and «Никогда» people for one rule, added by username.
struct ExceptionsView: View {
    let key: String
    let title: String
    @State var rule: PrivacyRule?
    let changed: (PrivacyRule) -> Void
    @State private var allowHandle = ""
    @State private var denyHandle = ""
    @State private var updating = false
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
        .disabled(updating)
        .navigationBarBackButtonHidden(updating)
    }

    private func list(_ header: String, people: [User], always: Bool) -> some View {
        Section(header) {
            ForEach(people) { person in
                PersonRow(user: person)
                    .swipeActions { Button("Убрать", role: .destructive) { Task { await remove(person, always: always) } } }
            }
            HStack {
                TextField("@ник", text: always ? $allowHandle : $denyHandle).textInputAutocapitalization(.never).autocorrectionDisabled()
                Button("Добавить") { Task { await add(always: always) } }.disabled((always ? allowHandle : denyHandle).trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
        }
    }

    private func add(always: Bool) async {
        guard !updating else { return }
        let input = (always ? allowHandle : denyHandle).trimmingCharacters(in: .whitespacesAndNewlines)
        let username = input.hasPrefix("@") ? String(input.dropFirst()) : input
        guard !username.isEmpty, let name = username.addingPercentEncoding(withAllowedCharacters: .alphanumerics) else { return }
        updating = true
        problem = nil
        defer { updating = false }
        do {
            let person = try await API.shared.get("/api/users/\(name)", as: User.self)
            var allow = rule?.allow ?? [], deny = rule?.deny ?? []
            allow.removeAll { $0.id == person.id }
            deny.removeAll { $0.id == person.id }
            if always { allow.append(person) } else { deny.append(person) }
            try await save(allow: allow, deny: deny)
            if always { allowHandle = "" } else { denyHandle = "" }
        } catch { problem = error.localizedDescription }
    }

    private func remove(_ person: User, always: Bool) async {
        guard !updating else { return }
        updating = true
        problem = nil
        defer { updating = false }
        var allow = rule?.allow ?? [], deny = rule?.deny ?? []
        allow.removeAll { $0.id == person.id }
        deny.removeAll { $0.id == person.id }
        do { try await save(allow: allow, deny: deny) } catch { problem = error.localizedDescription }
    }

    private func save(allow: [User], deny: [User]) async throws {
        let latest = try await API.shared.get("/api/users/me/privacy", as: PrivacyRules.self)
        guard let fresh = latest.rules.first(where: { $0.rule == key }) else { throw URLError(.badServerResponse) }
        guard fresh.audience == rule?.audience, Set(fresh.allow.map(\.id)) == Set(rule?.allow.map(\.id) ?? []),
              Set(fresh.deny.map(\.id)) == Set(rule?.deny.map(\.id) ?? []) else {
            rule = fresh
            changed(fresh)
            throw NSError(domain: "GRAM.Privacy", code: 1, userInfo: [NSLocalizedDescriptionKey: "Правило изменилось на другом устройстве. Проверьте обновлённый список и повторите действие."])
        }
        let update = PrivacyRuleUpdate(audience: fresh.audience, allowIds: allow.map(\.id), denyIds: deny.map(\.id))
        let saved = try await API.shared.put("/api/users/me/privacy/\(key)", update, as: PrivacyRule.self)
        rule = saved
        changed(saved)
    }
}

// MARK: Notifications

struct NotificationSettingsView: View {
    @StateObject private var prefs = AccountPreferences()

    var body: some View {
        Form {
            if prefs.loaded {
                Section("Что присылать") {
                    Toggle("Сообщения", isOn: prefs.value(\.notifyMessages, fallback: true))
                    Toggle("Лайки", isOn: prefs.value(\.notifyLikes, fallback: true))
                    Toggle("Комментарии", isOn: prefs.value(\.notifyComments, fallback: true))
                    Toggle("Подписчики", isOn: prefs.value(\.notifyFollows, fallback: true))
                    Toggle("Подарки", isOn: prefs.value(\.notifyGifts, fallback: true))
                    Toggle("Звёзды", isOn: prefs.value(\.notifyStars, fallback: true))
                }
            } else if prefs.busy { ProgressView() }
            else { Button("Загрузить заново") { Task { await prefs.load(privacy: false) } } }
        }
        .disabled(prefs.busy)
        .scrollContentBackground(.hidden)
        .background(Theme.canvas)
        .navigationTitle("Уведомления")
        .task { await prefs.load(privacy: false) }
        .refreshable { await prefs.load(privacy: false) }
        .alert("Настройки", isPresented: Binding(get: { prefs.problem != nil }, set: { if !$0 { prefs.problem = nil } })) {
            Button("OK", role: .cancel) {}
        } message: { Text(prefs.problem ?? "") }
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
                            Text(device(item.userAgent)).font(.gram(16, .semibold))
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
    @EnvironmentObject private var session: Session
    var title = "Подарки"
    @State private var gifts: [GiftSummary] = []
    @State private var loaded = false
    @State private var opened: GiftSummary?
    @State private var giftIssue: String?
    @State private var offers = false

    var body: some View {
        ScrollView {
            if let giftIssue {
                Text(giftIssue).font(.footnote).foregroundStyle(Theme.unread).padding(.top, 24)
                Button("Повторить") { Task { await load() } }
            } else if !loaded {
                ProgressView().padding(32)
            } else if gifts.isEmpty {
                Text("Подарков пока нет.").foregroundStyle(Theme.muted).padding(32)
            }
            if !gifts.isEmpty {
                GiftCollectionGrid(gifts: gifts, mine: username == session.me?.username) { opened = $0 }
            }
        }
        .background(Theme.canvas)
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                if username == session.me?.username {
                    Button { offers = true } label: { Label("Предложения", systemImage: "tray.full") }
                        .accessibilityIdentifier("collection.offers")
                }
                NavigationLink { GiftShopView(recipient: username == session.me?.username ? nil : username) } label: {
                    Label("Магазин", systemImage: "bag")
                }
            }
        }
        .sheet(isPresented: $offers) {
            GiftOffersView { _ in Task { await load() } }
        }
        .sheet(item: $opened) { gift in
            GiftSheet(gift: gift) { Task { await load() } }
                .environmentObject(session).preferredColorScheme(.dark)
        }
        .task { await load() }
        .refreshable { await load() }
    }

    private func load() async {
        giftIssue = nil
        do {
            gifts = try await API.shared.get("/api/gifts?owner=\(username)", as: [GiftSummary].self)
            loaded = true
        } catch {
            if !Task.isCancelled { giftIssue = error.localizedDescription }
        }
    }
}
