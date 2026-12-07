import Foundation

// Shapes of the GRAM website API (web/src/lib/types.ts). Everything optional that the API may
// leave out, so a new field on the server never breaks the app.

struct User: Codable, Identifiable, Hashable {
    let id: String
    var username: String
    var displayName: String?
    var avatarUrl: String?
    var bio: String?
    var isVerified: Bool?
    var verificationTier: String?
    var isPremium: Bool?
    var isOnline: Bool?
    var lastSeenAt: String?
    var presenceHidden: Bool?
    var profileColor: String?
    var followersCount: Int?
    var followingCount: Int?
    var postsCount: Int?
    var websiteUrl: String?
    var birthday: String?
    var featuredGift: GiftSummary?
    var nameGift: GiftSummary?
    var coverGifts: [GiftSummary]?
    var isFollowing: Bool?

    var name: String { (displayName?.isEmpty == false ? displayName : nil) ?? username }
    var verified: Bool { isVerified == true }
}

struct GiftSummary: Codable, Identifiable, Hashable {
    let id: String
    var name: String?
    var slug: String?
    var rarity: String?
    var serialNumber: Int?
    var imageUrl: String?
    var accent: String?
    var pattern: String?
    var backdropEdge: String?
    var upgraded: Bool?
    var message: String?
    var modelName: String?
}

struct Chat: Codable, Identifiable, Hashable {
    let id: String
    var participant: User?
    var peer: User?
    var title: String?
    var isGroup: Bool?
    var kind: String?
    var avatarUrl: String?
    var lastMessage: String?
    var updatedAt: String?
    var unreadCount: Int?
    var pinned: Bool?
    var muted: Bool?
    var archived: Bool?
    var markedUnread: Bool?
    var isSecret: Bool?
    var membersCount: Int?

    var other: User? { peer ?? participant }
    var displayTitle: String { (title?.isEmpty == false ? title : nil) ?? other?.name ?? "Чат" }
    var avatar: String? { avatarUrl ?? other?.avatarUrl }
}

struct Message: Codable, Identifiable, Hashable {
    let id: String
    var chatId: String?
    var senderId: String?
    var sender: User?
    var content: String?
    var mediaUrl: String?
    var mediaKind: String?
    var createdAt: String?
    var isMine: Bool?
    var status: String?
    var service: Bool?
    var gift: GiftSummary?
    var giftClaimable: Bool?
    var giftClaimedBy: User?
    var sticker: String?
    var read: Bool?
    var editedAt: String?
    var pinned: Bool?
    var fileUrl: String?
    var fileName: String?
    var fileSize: Int?
    var replyTo: MessageQuote?
    var reactions: [Reaction]?
    var forwardedFrom: User?
    var diceValue: Int?
}

struct MessageQuote: Codable, Hashable {
    let id: String
    var senderName: String?
    var content: String?
}

struct Reaction: Codable, Hashable {
    var emoji: String
    var count: Int
    var mine: Bool?
}

struct ChatStateInput: Encodable {
    var pinned: Bool? = nil
    var archived: Bool? = nil
    var markedUnread: Bool? = nil
    var muted: Bool? = nil
}

struct ReplyMessageInput: Encodable {
    let content: String
    let replyToId: String?
}

struct ReactionInput: Encodable { let emoji: String }

struct Comment: Codable, Identifiable, Hashable {
    let id: String
    var postId: String?
    var author: User?
    var content: String
    var createdAt: String?
    var parentId: String?
    var likesCount: Int?
    var likedByMe: Bool?
    var canDelete: Bool?
}

struct CommentInput: Encodable {
    let content: String
    var parentId: String? = nil
}

struct PostInput: Encodable {
    let content: String
    var imageUrls: [String]? = nil
}

struct Uploaded: Codable { let url: String }
struct ToggleState: Codable { var active: Bool; var count: Int }

struct Post: Codable, Identifiable, Hashable {
    let id: String
    var author: User?
    var content: String?
    var mediaUrl: String?
    var imageUrl: String?
    var imageUrls: [String]?
    var createdAt: String?
    var likesCount: Int?
    var commentsCount: Int?
    var repostsCount: Int?
    var viewsCount: Int?
    var isLiked: Bool?
    var likedByMe: Bool?
    var isBookmarked: Bool?
    var isReposted: Bool?

    var picture: String? { imageUrls?.first ?? imageUrl ?? mediaUrl }
}

struct NotificationItem: Codable, Identifiable, Hashable {
    let id: String
    var kind: String?
    var actor: User?
    var text: String?
    var message: String?
    var createdAt: String?
    var isRead: Bool?
}

struct LoginInput: Encodable {
    let identifier: String
    let password: String
}

struct EmailCodeInput: Encodable {
    let challengeId: String
    let code: String
}

/// POST /api/auth/login answers either a session or an e-mail code challenge.
struct AuthStart: Decodable {
    var user: User?
    var challengeId: String?
    var maskedEmail: String?
}

struct SendMessageInput: Encodable {
    let content: String
}

enum DateText {
    private static let parser: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }()
    private static let plain = ISO8601DateFormatter()

    static func date(_ value: String?) -> Date? {
        guard let value else { return nil }
        return parser.date(from: value) ?? plain.date(from: value)
    }

    /// "21:40" today, "вчера", or a short date — as chat lists show it.
    static func short(_ value: String?) -> String {
        guard let date = date(value) else { return "" }
        let calendar = Calendar.current
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "ru_RU")
        if calendar.isDateInToday(date) { formatter.dateFormat = "HH:mm" }
        else if calendar.isDateInYesterday(date) { return "вчера" }
        else { formatter.dateFormat = "d MMM" }
        return formatter.string(from: date)
    }

    static func time(_ value: String?) -> String {
        guard let date = date(value) else { return "" }
        let formatter = DateFormatter()
        formatter.dateFormat = "HH:mm"
        return formatter.string(from: date)
    }
}
