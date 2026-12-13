import Foundation

/// URL parsing is shared by the chat, captions, posts and link cards. Only exact
/// GRAM origins and known path shapes may turn into authenticated API requests.
struct GramLink: Hashable {
    enum Kind: Hashable {
        case post, profile, community, channel, invite, tag, gift, auction, release, organization, chat, archive, page, external
    }
    let url: URL
    let kind: Kind
    let key: String

    init?(_ url: URL) {
        guard let scheme = url.scheme?.lowercased(), ["https","http"].contains(scheme),
              let host = url.host?.lowercased(), !host.isEmpty,
              url.user == nil, url.password == nil else { return nil }
        self.url = url
        guard ["imlarp.xyz","www.imlarp.xyz"].contains(host),
              url.port == nil || url.port == (scheme == "https" ? 443 : 80) else {
            kind = .external
            key = host
            return
        }
        let parts = Array(url.pathComponents.dropFirst())
        let first = parts.first ?? ""
        var last = parts.last ?? ""
        if ["u","profile"].contains(first), last.hasPrefix("@") { last.removeFirst() }
        let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        func valid(_ name: String) -> Bool {
            name.range(of: #"\A[a-zA-Z0-9_-]{1,100}\z"#, options: .regularExpression) != nil
        }
        if first == "chats", parts.count == 1 {
            if let id = query.first(where: { $0.name == "chat" })?.value, valid(id) {
                kind = .chat; key = id; return
            }
            if query.contains(where: { $0.name == "filter" && $0.value == "archived" }) {
                kind = .archive; key = ""; return
            }
        }
        if parts.count == 2, ["tags","tag"].contains(first),
           last.range(of: #"\A[\p{L}\p{M}\p{N}_]{1,50}\z"#, options: .regularExpression) != nil {
            kind = .tag; key = last.lowercased(); return
        }
        if parts.count == 2 && valid(last) {
            switch first {
            case "post": kind = .post
            case "profile","u": kind = .profile
            case "communities","c": kind = .community
            case "ch" where ChannelDraft.validHandle(last.lowercased()): kind = .channel
            case "join": kind = .invite
            case "gift": kind = .gift
            case "organizations": kind = .organization
            default: kind = .page; key = parts.joined(separator: "/"); return
            }
            key = [.channel,.profile,.community].contains(kind) ? last.lowercased() : last
        } else if parts.count == 3, valid(last), first == "gift", ["auction","release"].contains(parts[1]) {
            kind = parts[1] == "auction" ? .auction : .release
            key = last
        } else if parts.count == 1 && first.hasPrefix("@") && valid(String(first.dropFirst())) {
            kind = .profile; key = String(first.dropFirst()).lowercased()
        } else {
            kind = .page; key = parts.joined(separator: "/")
        }
    }

    static let pageNames = [
        "":"Главная", "admin":"Администрирование", "appearance":"Оформление", "communities":"Сообщества",
        "chats":"Чаты", "contacts":"Контакты", "discover":"Обзор", "forbes":"Рейтинг", "gifts":"Подарки",
        "invite":"Пригласить друзей", "market":"Маркет", "notifications":"Уведомления", "organizations":"Организации",
        "pass":"Сезонный пропуск", "premium":"GRAM Premium", "saved":"Сохранённое", "settings":"Настройки",
        "settings/security":"Безопасность", "settings/site":"Настройки сайта", "stars":"Звёзды", "studio":"Студия",
        "wallet":"Кошелёк", "login":"Вход", "login/qr":"Вход по QR", "login/recover":"Восстановление доступа",
        "onboarding":"Начало работы", "register":"Регистрация", "welcome":"Добро пожаловать", "about":"О GRAM",
        "apps":"Приложения", "community-guidelines":"Правила сообщества", "cookies":"Файлы cookie",
        "creator-terms":"Условия для авторов", "data-processing":"Обработка данных", "developers":"Разработчикам",
        "developers/client-api":"API клиента", "developers/realtime":"События", "documents":"Документы",
        "faq":"Частые вопросы", "features":"Возможности", "glossary":"Словарь", "help":"Помощь",
        "privacy":"Конфиденциальность", "protocol":"Протокол", "public-home":"GRAM", "report":"Пожаловаться",
        "security":"Безопасность", "status":"Статус сервисов", "terms":"Условия использования"
    ]
}

struct GramText {
    struct Styles: OptionSet {
        let rawValue: Int
        static let bold = Self(rawValue: 1)
        static let italic = Self(rawValue: 2)
        static let underline = Self(rawValue: 4)
        static let strike = Self(rawValue: 8)
        static let code = Self(rawValue: 16)
    }
    struct Part {
        let text: String
        let styles: Styles
        var url: URL?
        var inlineOnly = false
    }
    let parts: [Part]
    var card: GramLink? {
        let explicit = parts.first { !$0.inlineOnly && $0.url != nil }
        if let url = explicit?.url { return GramLink(url) }
        let visible = parts.filter { !$0.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
        return visible.count == 1 ? visible.first?.url.flatMap(GramLink.init) : nil
    }

    init(_ text: String) {
        parts = Self.parse(text, styles: [], depth: 0)
    }

    private static let format = try! NSRegularExpression(pattern: #"\*\*((?:(?!\*\*)[\s\S])+)\*\*|(?<!\w)__((?:(?!__)[\s\S])+)__(?!\w)|~~((?:(?!~~)[\s\S])+)~~|\x60([^\x60]+)\x60|\*([^*\n]+)\*|\[([^\]\n]+)\]\((https?://[^\s)]+)\)"#, options: [.caseInsensitive])
    private static let pagePattern = GramLink.pageNames.keys.filter { !$0.isEmpty }
        .sorted { $0.count > $1.count }
        .map { NSRegularExpression.escapedPattern(for: $0) }
        .joined(separator: "|")
    private static let tokens = try! NSRegularExpression(pattern: #"(?<![\p{L}\p{N}_@./])(?:https?://[^\s<>"«»]+|(?:[\p{L}\p{N}][\p{L}\p{N}-]{0,62}\.)+[\p{L}]{2,63}(?![\p{L}\p{N}_-])(?::\d{1,5})?(?:[/?#][^\s<>"«»]*)?|/(?:post|u|profile|communities|c|ch|join|gift|tags?|organizations|chats)(?=[/?])[^\s<>"«»]+|/(?:\#(pagePattern))(?![\p{L}\p{N}_/-])(?:[?#][^\s<>"«»]*)?|@[a-z][a-z0-9_]{2,31}(?![a-z0-9_])|#[\p{L}\p{M}\p{N}_]{2,50}(?![\p{L}\p{M}\p{N}_]))"#, options: [.caseInsensitive])

    private static func parse(_ text: String, styles: Styles, depth: Int) -> [Part] {
        let ns = text as NSString
        var output: [Part] = []
        var cursor = 0
        let formats: [Styles] = [.bold, .underline, .strike, .code, .italic]
        if depth < 5 {
            for match in format.matches(in: text, range: NSRange(location: 0, length: ns.length)) {
                if match.range.location > cursor {
                    output += plain(ns.substring(with: NSRange(location: cursor, length: match.range.location - cursor)), styles)
                }
                if let i = (1...5).first(where: { match.range(at: $0).location != NSNotFound }) {
                    let s = ns.substring(with: match.range(at: i))
                    let nested = styles.union(formats[i - 1])
                    if i == 4 { output.append(Part(text: s, styles: nested)) }
                    else { output += parse(s, styles: nested, depth: depth + 1) }
                } else if let url = URL(string: ns.substring(with: match.range(at: 7))), GramLink(url) != nil {
                    output.append(Part(text: ns.substring(with: match.range(at: 6)), styles: styles, url: url))
                } else { output.append(Part(text: ns.substring(with: match.range), styles: styles)) }
                cursor = NSMaxRange(match.range)
            }
        }
        if cursor < ns.length { output += plain(ns.substring(from: cursor), styles) }
        return output
    }

    private static func plain(_ text: String, _ style: Styles) -> [Part] {
        let ns = text as NSString
        var output: [Part] = []
        var cursor = 0
        for match in tokens.matches(in: text, range: NSRange(location: 0, length: ns.length)) {
            var value = ns.substring(with: match.range)
            let inline = value.first == "@" || value.first == "#"
            if !inline {
                var closings = value.reduce(into: 0) { count, c in
                    if c == "(" { count -= 1 } else if c == ")" { count += 1 }
                }
                while let last = value.last {
                    if ".,!?;:…]}'”’".contains(last) { value.removeLast() }
                    else if last == ")" && closings > 0 { closings -= 1; value.removeLast() }
                    else { break }
                }
            }
            let target: String
            if value.first == "@" { target = "https://imlarp.xyz/u/" + value.dropFirst().lowercased() }
            else if value.first == "#" { target = "https://imlarp.xyz/tags/" + value.dropFirst().lowercased() }
            else if value.first == "/" { target = "https://imlarp.xyz" + value }
            else { target = value.lowercased().hasPrefix("http://") || value.lowercased().hasPrefix("https://") ? value : "https://" + value }
            guard let url = URL(string: target), GramLink(url) != nil else { continue }
            if match.range.location > cursor {
                output.append(Part(text: ns.substring(with: NSRange(location: cursor, length: match.range.location - cursor)), styles: style))
            }
            output.append(Part(text: value, styles: style, url: url, inlineOnly: inline))
            cursor = match.range.location + value.utf16.count
        }
        if cursor < ns.length { output.append(Part(text: ns.substring(from: cursor), styles: style)) }
        return output
    }
}
