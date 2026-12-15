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
    var featuredCommunitySlugs: [String]?
    var featuredCommunitySlug: String?
    var displayedCommunities: [String] {
        let items = featuredCommunitySlugs ?? featuredCommunitySlug.map { [$0] } ?? []
        var seen = Set<String>()
        return Array(items.filter { !$0.isEmpty && seen.insert($0).inserted }.prefix(6))
    }
    var featuredGift: GiftSummary?
    var nameGift: GiftSummary?
    var coverGifts: [GiftSummary]?
    var isFollowing: Bool?
    // The profile page (UserProfile on the API) and the look a profile wears.
    var coverUrl: String?
    var location: String?
    var roleTitle: String?
    var telegramUrl: String?
    var githubUrl: String?
    var profileLinks: [ProfileLinkItem]?
    var badges: [Badge]?
    var nameMarks: [String]?
    var joinedAt: String?
    var isMe: Bool?
    var isPrivate: Bool?
    var canViewContent: Bool?
    var followRequested: Bool?
    var isBlocked: Bool?
    var blockedMe: Bool?
    var wallEnabled: Bool?
    var wallCount: Int?
    var canPostOnWall: Bool?
    var starsBalance: Int?
    var streakDays: Int?
    var ratingLevel: Int?
    var statusEmoji: String?
    var statusText: String?
    var profileViews: Int?
    var registrationNumber: Int?
    var isAdmin: Bool?
    var profileSongTitle: String?
    var profileSongArtist: String?
    var profileSongUrl: String?
    var unlockedPassStyles: [String]?
    var nameFont: String?
    var nameEffect: String?
    var profileEffect: String?
    var profileTrail: String?
    var profileLayout: String?
    var profileIcons: String?
    var profileTint: String?
    var levelColor: String?
    var avatarRing: String?
    var cardFrame: String?
    var themeFrom: String?
    var themeTo: String?
    var profileDecoration: String?
    var stickers: [ProfileSticker]?
    var balanceStickers: [ProfileSticker]?
    var crownUntil: String?
    var isOfficial: Bool?
    var isBanned: Bool?
    var heavilyReported: Bool?
    var banReason: String?
    var note: String?
    var canEditNote: Bool?
    var organization: String?
    var relatedUsernames: [String]?
    var ownedUsernames: [String]?
    var tonWallet: String?
    var extraTags: [String]?
    var anonymousNumber: String?
    var streakBest: Int?
    var streakTotal: Int?
    var streakToday: Bool?
    var ratingPoints: Int?
    var ratingProgress: Double?
    var ratingNextLevelAt: Int?
    var cardPattern: String?
    var namePlate: String?

    var name: String { (displayName?.isEmpty == false ? displayName : nil) ?? username }
    var verified: Bool { isVerified == true }
    var displayedBadges: [Badge] { (badges ?? []).filter { $0.visibleInProfile != false } }
    var wearsCrown: Bool { (DateText.date(crownUntil) ?? .distantPast) > Date() }

    // The profile page uses the owner's chosen slots first, then the best public collectible.
    func identityGift(in collection: [GiftSummary]) -> GiftSummary? {
        if let gift = nameGift ?? featuredGift { return gift }
        let ranks = ["mythic": 4, "legendary": 3, "epic": 2, "rare": 1]
        return collection.lazy.filter { $0.hiddenInProfile != true }.max { a, b in
            let lhs = ranks[a.rarity ?? "", default: 0], rhs = ranks[b.rarity ?? "", default: 0]
            if lhs != rhs { return lhs < rhs }
            if (a.valueStars ?? 0) != (b.valueStars ?? 0) { return (a.valueStars ?? 0) < (b.valueStars ?? 0) }
            return (a.serialNumber ?? .max) > (b.serialNumber ?? .max)
        }
    }
}

struct ProfileLinkItem: Codable, Hashable {
    var url: String
    var title: String?
}

struct Badge: Codable, Hashable, Identifiable {
    let id: String
    var slug: String
    var title: String
    var imageUrl: String?
    var description: String?
    var rarity: String?
    var qualification: String?
    var points: Int?
    var issuedAt: String?
    var issuer: String?
    var visibleInProfile: Bool?
}

struct BadgeShelf: Decodable {
    struct Offer: Decodable, Identifiable {
        let badge: Badge
        let earned: Bool
        let progress: Int?
        let target: Int?
        var id: String { badge.slug }
    }
    let limit: Int
    let slots: [String]
    let badges: [Offer]

    func toggling(_ slug: String, in selection: [String]) -> [String] {
        if selection.contains(slug) { return selection.filter { $0 != slug } }
        guard selection.count < limit, badges.contains(where: { $0.id == slug && $0.earned }) else { return selection }
        return selection + [slug]
    }
}

struct ProfileSticker: Codable, Hashable, Identifiable {
    let gift: GiftSummary
    var x: Double
    var y: Double
    var scale: Double
    var rotation: Int
    var id: String { gift.id }
    struct Placement: Encodable {
        let giftId: String
        let x, y, scale: Double
        let rotation: Int
    }
    var placement: Placement {
        Placement(giftId: gift.id, x: max(0, min(1, x)), y: max(0, min(1, y)),
                  scale: max(0.4, min(2.5, scale)), rotation: max(-180, min(180, rotation)))
    }
}

struct ProfileVisitor: Decodable {
    let user: User?
    let viewedAt: String
    let visits: Int
}

struct MembershipBadge: Decodable {
    let id: String
    let name: String
    let glyphType: String
    let glyph: String?
    let glyphSvg: String?
    let glyphColor: String
    let colorFrom: String
    let colorTo: String
}

struct ProfileStory: Codable, Hashable, Identifiable {
    let id: String
    var title: String?
    var mediaUrl: String?
    var createdAt: String?
    var highlight: Bool?
    var viewsCount: Int?
    var isMine: Bool?
}

struct ParentPost: Codable, Hashable {
    let id: String
    var author: User?
    var content: String?
    var imageUrl: String?
}

struct ProfileReply: Codable, Hashable, Identifiable {
    let id: String
    var postId: String?
    var author: User?
    var content: String
    var createdAt: String?
    var parentPost: ParentPost?
}

/// Keep the short form independent from User, which may itself contain a gift.
struct GiftPerson: Codable, Hashable {
    let username: String
    var displayName: String?
}

/// A chat embeds just the price and status. The private inbox adds the parties and gift ID.
struct GiftOffer: Codable, Identifiable, Hashable {
    let id: String
    let amountStars: Int
    let status: String
    var expiresAt: String?
    var giftId: String?
    var buyer: GiftPerson?
    var seller: GiftPerson?
    var heldStars: Int?

    var pending: Bool {
        status == "pending" && (DateText.date(expiresAt).map { $0 > Date() } ?? true)
    }

    var statusLabel: String {
        switch status {
        case "accepted": "Принято"
        case "declined": "Отклонено"
        case "cancelled", "canceled": "Отозвано"
        case "expired": "Срок истёк"
        case "pending": pending ? "Ждёт ответа" : "Срок истёк"
        default: "Закрыто"
        }
    }
}

struct GiftEvent: Codable, Hashable {
    let event: String
    var fromUser: GiftPerson?
    var toUser: GiftPerson?
    var occurredAt: String?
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
    var upgradedAt: String?
    var message: String?
    var modelName: String?
    var valueStars: Int?
    var isOwnedByMe: Bool?
    var designSlug: String?
    var model: String?
    var symbol: String?
    var patternColor: String?
    var art: String?

    var showcasedAs: String?
    var hiddenInProfile: Bool?
    var isPinned: Bool?

    // These are only populated by GiftOut. A chat preview cannot grant ownership.
    var ownerUsername: String?
    var sender: GiftPerson?
    var senderHidden: Bool?
    var sentByMe: Bool?
    var receivedAt: String?
    var editionSize: Int?
    var backdrop: String?
    var provenance: [GiftEvent]?
    var communityTitle: String?
    var communitySlug: String?
    var canUpgrade: Bool?
    var upgradePriceStars: Int?
    var transferFeeStars: Int?
    var canDiscard: Bool?
    var exchangeStars: Int?
    var exchangeUntil: String?
    var salePriceStars: Int?
    var isListed: Bool?
    var auctionId: String?
    var offersDisabled: Bool?

    var senderLabel: String? {
        if sentByMe == true { return senderHidden == true ? "Вы · анонимно" : "Вы" }
        if senderHidden == true { return "Анонимно" }
        return sender.map { "@" + $0.username }
    }

    var isForSale: Bool { isListed == true || salePriceStars != nil }
    var canTrade: Bool { canUpgrade == true && auctionId == nil }
    var canUseInCraft: Bool {
        isOwnedByMe == true && canTrade && !isForSale && designSlug?.isEmpty == false
    }
    func craftCandidates(in collection: [GiftSummary]) -> [GiftSummary] {
        guard canUseInCraft else { return [] }
        var ids = Set<String>()
        return ([self] + collection).filter {
            $0.canUseInCraft && $0.designSlug == designSlug && ids.insert($0.id).inserted
        }
    }

    /// A chat's GiftCompact says `upgraded`; a collection's GiftOut says when it was upgraded.
    var isUpgraded: Bool { upgraded == true || upgradedAt != nil }
}

struct MarketGift: Decodable, Identifiable {
    let giftId: String
    let name: String
    let serialNumber: Int
    let priceStars: Int
    let owner: GiftPerson
    let designSlug: String
    var imageUrl: String?
    var accent: String?
    var pattern: String?
    var backdropEdge: String?
    var model: String?
    var symbol: String?
    var upgraded: Bool?
    var isMine: Bool?
    var id: String { giftId }
    var preview: GiftSummary {
        // A listing price and a bid aren't interchangeable. Get current sale terms on open.
        GiftSummary(id: giftId, name: name, serialNumber: serialNumber, imageUrl: imageUrl,
                    accent: accent, pattern: pattern, backdropEdge: backdropEdge, upgraded: upgraded,
                    designSlug: designSlug, model: model, symbol: symbol)
    }
}

struct AuctionLot: Decodable, Identifiable {
    struct Bid: Decodable, Identifiable {
        let id: String
        let bidder: GiftPerson
        let amount: Int
        let createdAt: String
    }
    let id: String
    let lot: MarketGift
    let seller: GiftPerson
    let nextMinBid: Int
    let bidsCount: Int
    let status: String
    let endsAt: String
    let isMine: Bool
    let leading: Bool
    let bids: [Bid]
    var winner: GiftPerson?
    var currentBid: Int?
    var active: Bool { status == "active" }
    var cancellable: Bool { active && isMine && bidsCount == 0 }
    func mayBid(_ amount: Int) -> Bool {
        active && !isMine && !leading && amount >= nextMinBid && amount <= 10_000_000
    }
}

struct GiftListing: Encodable {
    let priceStars: Int?
    enum CodingKeys: String, CodingKey { case priceStars }
    func encode(to encoder: Encoder) throws {
        var values = encoder.container(keyedBy: CodingKeys.self)
        try values.encode(priceStars, forKey: .priceStars)
    }
}

struct GiftCraftInput: Encodable {
    let giftIds: [String]
    let target: String
    static func chance(for count: Int) -> Int {
        switch count {
        case 1: 20
        case 2: 45
        case 3: 70
        case 4: 95
        default: 0
        }
    }
}

struct GiftCraftResult: Decodable {
    let success: Bool
    let burned: [String]
    var gift: GiftSummary?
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
    var peerBlocked: Bool?
    var blockedByPeer: Bool?
    var autodeleteSeconds: Int?
    var isOwner: Bool?
    var isPublic: Bool?
    var canInvite: Bool?
    var inviteCode: String?
    var canPublish: Bool?
    var channelHandle: String?
    var channelDescription: String?
    var channelReactions: Bool?
    var hasDiscussion: Bool?

    var isChannel: Bool { kind == "channel" }
    var allowsReactions: Bool { isChannel ? channelReactions != false : writable }
    var channelLink: URL? {
        guard isChannel else { return nil }
        if isPublic == true, let handle = channelHandle {
            return URL(string: "https://imlarp.xyz/ch/" + handle)
        }
        guard let code = inviteCode, canPublish == true else { return nil }
        return URL(string: "https://imlarp.xyz/join/" + code)
    }

    var secret: Bool { isSecret == true || kind == "secret" }
    var writable: Bool { (!isChannel || canPublish == true) && !secret && peerBlocked != true && blockedByPeer != true }

    var other: User? { peer ?? participant }
    var displayTitle: String { (title?.isEmpty == false ? title : nil) ?? other?.name ?? "Чат" }
    var avatar: String? { avatarUrl ?? other?.avatarUrl }
}

struct Message: Codable, Identifiable, Hashable {
    let id: String
    var chatId: String?
    var senderId: String?
    var senderKind: String?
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
    var giftOffer: GiftOffer?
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
    var poll: ConversationPoll?
    var premiumGift: PremiumMessage?
    var voiceDurationMs: Int?
    var voicePeaks: [Int]?

    var isTransferable: Bool {
        service != true && gift == nil && premiumGift == nil && poll == nil && sticker == nil && diceValue == nil
    }
    var editable: Bool { isMine == true && isTransferable && !(content ?? "").isEmpty }
    var summary: String {
        if let gift { return gift.name ?? "Подарок" }
        if let poll { return poll.question }
        if let content, !content.isEmpty { return content }
        if let fileName { return fileName }
        if mediaKind == "voice" { return "Голосовое сообщение" }
        if mediaKind == "image" { return "Фотография" }
        return "Вложение"
    }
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
    var clientMessageId: String?
    var sendAs: String?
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
    var canEdit: Bool?
    var repliesCount: Int?
    var editedAt: String?
    var postAuthorId: String?
    var replyToDisplayName: String?
}

struct CommentInput: Encodable {
    let content: String
    var parentId: String? = nil
}

struct PostInput: Encodable, Equatable {
    let content: String
    var imageUrls: [String]? = nil
    var wallUsername: String? = nil
    var clientPostId: String?
    var pollOptions: [String]?
    var pollDurationDays: Int?
    var sensitive: Bool?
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
    var canEdit: Bool?
    var canDelete: Bool?
    var isMuted: Bool?
    var isPinned: Bool?
    var sensitive: Bool?
    var videoUrl: String?
    var fileUrl: String?
    var fileName: String?
    var linkUrl: String?
    var linkTitle: String?
    var editedAt: String?
    var communitySlug: String?
    var communityTitle: String?
    var communityAvatarUrl: String?
    var communityVerified: Bool?
    var repostedBy: User?
    var poll: PostPoll?

    func owned(by viewer: String?) -> Bool {
        guard let viewer, !viewer.isEmpty else { return false }
        return canEdit ?? (viewer == author?.id)
    }

    func canFlag(by viewer: String?) -> Bool {
        guard let viewer, let author, !viewer.isEmpty, !author.id.isEmpty else { return false }
        return !owned(by: viewer) && viewer != author.id
    }

    var pictures: [String] {
        if let imageUrls, !imageUrls.isEmpty { return imageUrls }
        return [imageUrl ?? mediaUrl].compactMap { $0 }
    }

    var picture: String? { pictures.first }
}

struct AlertsPage: Decodable {
    let items: [NotificationItem]
    let nextCursor: String?
}
struct AlertCount: Decodable { let unreadCount: Int }
struct AuthorMute: Decodable { let muted: Bool }
struct NotificationItem: Codable, Identifiable, Hashable {
    var entityId: String?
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

    /// "7 декабря 2026" for a moment or a bare "2026-12-07" date.
    static func day(_ value: String?) -> String {
        guard let value else { return "" }
        let date: Date?
        if value.count == 10 {
            let bare = DateFormatter()
            bare.dateFormat = "yyyy-MM-dd"
            bare.timeZone = TimeZone(identifier: "UTC")
            date = bare.date(from: value)
        } else {
            date = self.date(value)
        }
        guard let date else { return value }
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "ru_RU")
        formatter.dateFormat = value.count == 10 ? "d MMMM" : "d MMMM yyyy"
        if value.count == 10 { formatter.timeZone = TimeZone(identifier: "UTC") }
        return formatter.string(from: date)
    }

    static func time(_ value: String?) -> String {
        guard let date = date(value) else { return "" }
        let formatter = DateFormatter()
        formatter.dateFormat = "HH:mm"
        return formatter.string(from: date)
    }
}

struct AccountSettings: Codable {
    var showOnline: Bool?
    var privateAccount: Bool?
    var whoCanMessage: String?
    var showBirthday: Bool?
    var acceptGifts: Bool?
    var acceptUsernames: Bool?
    var showBalance: Bool?
    var wallEnabled: Bool?
    var wallAccess: String?
    var commentAccess: String?
    var whoCanAddToGroups: String?
    var ghostStories: Bool?
    var ghostRead: Bool?
    var notifyLikes: Bool?
    var notifyComments: Bool?
    var notifyFollows: Bool?
    var notifyGifts: Bool?
    var notifyMessages: Bool?
    var notifyStars: Bool?

    // Only encode the property that was touched. Another device may have changed the rest.
    static func change<T>(_ key: WritableKeyPath<AccountSettings, T?>, to value: T) -> AccountSettings {
        var patch = AccountSettings()
        patch[keyPath: key] = value
        return patch
    }
}

struct CommunityInfo: Decodable, Identifiable {
    let id: String
    let slug: String
    let title: String
    let description: String
    let avatarUrl: String?
    let coverUrl: String?
    let category: String?
    let location: String?
    let websiteUrl: String?
    let usernames: [String]?
    let canManage: Bool?
    var editable: Bool { canManage ?? (isOwner || role == "admin") }
    let isVerified: Bool
    let isMember: Bool
    let isOwner: Bool
    let isPrivate: Bool
    let role: String?
    let isPaid: Bool
    let membersCount: Int
    let postsCount: Int
}

struct GiftPurchaseInput: Encodable {
    var slug: String
    var toUsername: String?
    var toCommunity: String? = nil
    var message: String?
    var hideMyName: Bool
    var quantity: Int
}

struct CommunityMember: Decodable, Identifiable {
    var id: String { user.id }
    let user: User
    let role: String
    var description: String {
        switch role {
        case "owner": "Владелец"
        case "admin": "Администратор"
        default: "Участник"
        }
    }
}
