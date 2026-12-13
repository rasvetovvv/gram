import Foundation

struct ConversationPoll: Codable, Hashable {
    struct Choice: Codable, Hashable {
        let text: String
        var votes: Int
        var mine: Bool
        var doneBy: User?
    }
    let kind: String
    let question: String
    let options: [Choice]
    let multiple: Bool
    let voters: Int

    // The API replaces my entire poll vote. For a checklist it toggles only the supplied rows.
    func selection(toggling index: Int) -> [Int] {
        if kind == "checklist" { return [index] }
        if !multiple { return options[index].mine ? [] : [index] }
        return options.indices.filter { options[$0].mine != ($0 == index) }
    }
}

struct PremiumMessage: Codable, Hashable { let days: Int; let priceStars: Int }
struct MessageCorrection: Encodable { let content: String }
struct ForwardMessages: Encodable { let messageIds: [String]; let chatIds: [String] }
struct ChatResult: Decodable { let detail: String }
struct GroupRequest: Encodable { let title: String; let members: [String]; let isPublic: Bool }
struct MemberRequest: Encodable { let members: [String] }
struct GroupName: Encodable { let title: String }
struct TimerRequest: Encodable { let seconds: Int }
struct ChatVote: Encodable { let options: [Int] }
struct CreateChatPoll: Encodable {
    let kind: String
    let question: String
    let options: [String]
    let multiple: Bool
    let replyToId: String?
    var sendAs: String?
}
struct ChatFolder: Decodable, Identifiable {
    let id: String
    let title: String
    let chatIds: [String]
    let unreadCount: Int
}
struct ChatDetails: Decodable {
    struct Member: Decodable, Identifiable {
        let user: User
        let isOwner: Bool
        var isChannelAdmin: Bool?
        var id: String { user.id }
    }
    struct SharedLink: Decodable { let url: String; let messageId: String }
    struct Attachment: Decodable {
        let kind: String
        let url: String
        let messageId: String
        let name: String?
        let size: Int?
        var senderName: String? = nil
        var createdAt: String? = nil
    }
    let chat: Chat
    let members: [Member]
    let links: [SharedLink]
    let media: [Attachment]
    let files: [Attachment]
    let gifts: [GiftSummary]
    let messagesCount: Int
}

/// The tail is refreshed from the server. Older pages remain in memory while reading upwards.
enum ConversationHistory {
    static let pageSize = 100

    /// Read contiguous history towards an exact message ID. The server sends
    /// ascending rows per page. Never spin on an ignored or repeated cursor.
    struct Lookup {
        let target: String
        private(set) var cursor: String
        private(set) var found = false
        private(set) var hasOlder = true
        private(set) var count = 0
        private var visited = Set<String>()
        private var pages = [[Message]]()

        init(target: String, before cursor: String) {
            self.target = target
            self.cursor = cursor
        }

        mutating func receive(_ page: [Message]) {
            guard !found && hasOlder else { return }
            visited.insert(cursor)
            guard let next = page.first?.id, !visited.contains(next) else {
                hasOlder = false
                return
            }
            cursor = next
            pages.append(page)
            count += page.count
            found = page.contains { $0.id == target }
            hasOlder = page.count == ConversationHistory.pageSize
        }

        func applying(to current: [Message]) -> [Message] {
            ConversationHistory.prepend(Array(pages.reversed().joined()), to: current)
        }
    }

    static func merge(_ existing: [Message], tail: [Message]) -> [Message] {
        guard tail.count >= pageSize, let start = tail.first else { return tail }
        let boundary = existing.firstIndex(where: { $0.id == start.id })
        let older = boundary.map { Array(existing.prefix($0)) } ?? existing.filter {
            guard let date = DateText.date($0.createdAt), let first = DateText.date(start.createdAt) else { return false }
            return date < first
        }
        return prepend(older, to: tail)
    }

    static func prepend(_ earlier: [Message], to current: [Message]) -> [Message] {
        var seen = Set(current.map(\.id))
        return earlier.filter { seen.insert($0.id).inserted } + current
    }

    static func update(_ item: Message, in rows: inout [Message], append: Bool = false) {
        if item.pinned == true {
            for i in rows.indices where rows[i].pinned == true { rows[i].pinned = false }
        }
        if let i = rows.firstIndex(where: { $0.id == item.id }) { rows[i] = item }
        else if append { rows.append(item) }
    }
}

enum PhotoSize {
    static let maxWidth: CGFloat = 254

    // A tall screenshot may be only a few points wide. Keep its text readable
    // and centre the original in that exceptional case.
    static func bubbleWidth(_ size: CGSize, hasText: Bool) -> CGFloat {
        max(hasText ? 144 : 106, inline(size, available: maxWidth).width)
    }

    static func inline(_ size: CGSize, available: CGFloat) -> CGSize {
        guard size.width > 0, size.height > 0, available > 0 else { return CGSize(width: 0, height: 0) }
        let factor = min(1, min(maxWidth, available) / size.width, 306 / size.height)
        return CGSize(width: size.width * factor, height: size.height * factor)
    }
}

/// Positive dx means moving towards the start of the line, in either writing direction.
struct ReplyPull {
    static let threshold: CGFloat = 58
    private(set) var started = false
    private(set) var horizontal = false
    private(set) var displacement: CGFloat = 0
    var ready: Bool { displacement >= Self.threshold }

    mutating func finish(dx: CGFloat, dy: CGFloat) -> Bool {
        defer { self = Self() }
        track(dx: dx, dy: dy)
        return ready
    }

    mutating func track(dx: CGFloat, dy: CGFloat) {
        if !started {
            started = true
            horizontal = dx > abs(dy) * 1.5
        }
        guard horizontal else { return }
        let linear = min(Self.threshold, max(0, dx))
        let over = max(0, dx - Self.threshold)
        displacement = linear + 22 * over / (over + 44)
    }
}

struct ChannelDraft: Encodable {
    let title: String
    let description: String
    let isPublic: Bool?
    let handle: String?
    let reactions: Bool?

    static func validHandle(_ value: String) -> Bool {
        value.range(of: #"\A[a-z][a-z0-9_]{4,31}\z"#, options: .regularExpression) != nil
    }
}
struct ChannelAvailability: Decodable { let slug: String; let available: Bool }
struct ChannelRole: Encodable { let isAdmin: Bool }
struct ChatInvitation: Decodable {
    let chatId: String
    let title: String
    let avatarUrl: String?
    let membersCount: Int
    let isMember: Bool
    let isChannel: Bool
    let description: String?
}
