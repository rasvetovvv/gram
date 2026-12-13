import Foundation

struct PostPoll: Codable, Hashable {
    struct Option: Codable, Hashable {
        let index: Int
        let text: String
        let votes: Int
    }
    let options: [Option]
    let totalVotes: Int
    let myChoice: Int?
    let isExpired: Bool?
    let expiresAt: String?

    func closed(at now: Date) -> Bool {
        isExpired == true || (DateText.date(expiresAt).map { $0 <= now } ?? false)
    }
}

struct PostRewrite: Encodable {
    let content: String
    let sensitive: Bool
    let preserveLink = true
}

struct PostComplaint: Encodable {
    let reason: String
    let comment: String?
}

struct PostAudience: Decodable {
    let conversations: [Target]
    let people: [Target]
    let channels: [Target] // Communities in the original API.
    let broadcasts: [Target]?

    struct Target: Decodable, Identifiable {
        let kind: String
        let id: String
        let title: String?
        let username: String?
        let avatarUrl: String?
        let isSelf: Bool?

        var publishes: Bool { kind == "channel" || kind == "broadcast" }
        var destination: PostDelivery.Address { .init(kind: kind, id: id) }
        var name: String {
            if isSelf == true { return "Избранное" }
            if let title, !title.isEmpty { return title }
            return username ?? "Чат"
        }
    }
}

struct PostDelivery: Encodable {
    struct Address: Encodable, Hashable {
        let kind: String
        let id: String
    }
    let targets: [Address]
    let comment: String?
}

struct DeliveryReceipt: Decodable {
    let sent: Int
    let replayed: Bool
}

struct PostRead: Decodable {
    let viewsCount: Int
}

struct FeedFilter: Identifiable, Equatable {
    let scope: String
    let id: String

    func matches(_ post: Post) -> Bool {
        scope == "author" ? post.author?.id == id : post.id == id
    }
}

enum PostChange {
    case updated(Post)
    case deleted(String)
    case hidden(FeedFilter)
    case restored
    case viewed(String, Int)

    static let notification = Notification.Name("gram.post.changed")
    func publish() { NotificationCenter.default.post(name: Self.notification, object: self) }

    enum ListKind { case feed, profile, saved, other }

    func apply(to posts: inout [Post], in kind: ListKind) {
        switch self {
        case let .updated(value):
            if kind == .saved && value.isBookmarked == false {
                posts.removeAll { $0.id == value.id }
                return
            }
            if value.isPinned == true, let owner = value.author?.id {
                for i in posts.indices where posts[i].id != value.id && posts[i].isPinned == true &&
                    posts[i].communitySlug == value.communitySlug &&
                    (value.communitySlug != nil || posts[i].author?.id == owner) {
                    posts[i].isPinned = false
                }
            }
            guard let index = posts.firstIndex(where: { $0.id == value.id }) else { return }
            var fresh = value
            fresh.repostedBy = posts[index].repostedBy
            let pinChanged = (posts[index].isPinned == true) != (fresh.isPinned == true)
            posts[index] = fresh
            if kind == .profile, pinChanged, fresh.isPinned == true, fresh.repostedBy == nil {
                posts.remove(at: index)
                posts.insert(fresh, at: 0)
            }
        case let .deleted(id):
            posts.removeAll { $0.id == id }
        case let .hidden(rule):
            if kind == .feed { posts.removeAll(where: rule.matches) }
        case let .viewed(id, count):
            if let i = posts.firstIndex(where: { $0.id == id }) {
                posts[i].viewsCount = max(count, posts[i].viewsCount ?? 0)
            }
        case .restored: break
        }
    }
}
