import Foundation

enum CommentOrder: String, CaseIterable {
    case new, old, top

    var title: String {
        switch self {
        case .new: "Сначала новые"
        case .old: "Сначала старые"
        case .top: "Популярные"
        }
    }
}

struct CommentPage: Decodable {
    let comments: [Comment]
    let hasMore: Bool
    let nextCursor: String?
}

/// Each list has a separate cursor. The post order applies only to root comments.
struct Discussion {
    struct Branch {
        var ids: [String] = []
        var cursor: String?
        var started = false
        var expanded = false
    }

    struct Row: Identifiable {
        let key: String
        let depth: Int
        let more: Bool
        var id: String { more ? "more-" + key : key }
    }

    let postID: String
    var order: CommentOrder = .new
    private(set) var byID: [String: Comment] = [:]
    private var branches: [String: Branch] = [:]

    init(postID: String, order: CommentOrder = .new) {
        self.postID = postID
        self.order = order
    }

    func branch(_ parent: String = "") -> Branch { branches[parent] ?? Branch() }

    func path(_ parent: String = "") -> String {
        var value = parent.isEmpty
            ? "/api/feed/\(postID)/comments/page?sort=\(order.rawValue)&limit=30"
            : "/api/comments/\(parent)/replies?limit=20"
        if let cursor = branch(parent).cursor?.addingPercentEncoding(withAllowedCharacters: .alphanumerics) {
            value += "&cursor=" + cursor
        }
        return value
    }

    mutating func receive(_ page: CommentPage, under parent: String = "") {
        guard parent.isEmpty || byID[parent] != nil else { return }
        var children = branch(parent)
        var known = Set(children.ids)
        for comment in page.comments where (comment.parentId ?? "") == parent && comment.postId == postID {
            byID[comment.id] = comment
            if known.insert(comment.id).inserted { children.ids.append(comment.id) }
        }
        children.started = true
        children.expanded = true
        children.cursor = page.hasMore && page.nextCursor != children.cursor ? page.nextCursor : nil
        branches[parent] = children
    }

    mutating func toggle(_ id: String) {
        guard branches[id] != nil else { return }
        branches[id]?.expanded.toggle()
    }

    mutating func update(_ comment: Comment) {
        guard let old = byID[comment.id], old.postId == comment.postId else { return }
        var edited = comment
        // Like responses use the compact schema, without the two native decorations.
        edited.postAuthorId = comment.postAuthorId ?? old.postAuthorId
        edited.replyToDisplayName = comment.replyToDisplayName ?? old.replyToDisplayName
        byID[comment.id] = edited
    }

    mutating func insert(_ comment: Comment) {
        guard comment.postId == postID, byID[comment.id] == nil else { return }
        let parent = comment.parentId ?? ""
        var children = branch(parent)
        if var original = byID[parent] {
            let count = original.repliesCount ?? children.ids.count
            original.repliesCount = count + 1
            byID[parent] = original
            if count == 0 { children.started = true }
            children.expanded = true
        }
        if parent.isEmpty && order == .new { children.ids.insert(comment.id, at: 0) }
        else { children.ids.append(comment.id) }
        byID[comment.id] = comment
        branches[parent] = children
    }

    @discardableResult
    mutating func remove(_ id: String) -> Set<String> {
        guard let comment = byID[id] else { return [] }
        let parent = comment.parentId ?? ""
        branches[parent]?.ids.removeAll { $0 == id }
        if let count = byID[parent]?.repliesCount {
            byID[parent]?.repliesCount = max(0, count - 1)
        }
        var pending = [id]
        var removed = Set<String>()
        while let key = pending.popLast() {
            if !removed.insert(key).inserted { continue }
            pending.append(contentsOf: branches.removeValue(forKey: key)?.ids ?? [])
            byID.removeValue(forKey: key)
        }
        return removed
    }

    // Flatten only expanded branches. Deep replies never require recursive SwiftUI views.
    var rows: [Row] {
        var output: [Row] = []
        var stack: [Row] = []
        var seen = Set<String>()
        func push(_ key: String, _ depth: Int) {
            let group = branch(key)
            if group.cursor != nil || (!key.isEmpty && !group.started) {
                stack.append(Row(key: key, depth: depth, more: true))
            }
            for id in group.ids.reversed() { stack.append(Row(key: id, depth: depth, more: false)) }
        }
        push("", 0)
        while let row = stack.popLast() {
            guard seen.insert(row.id).inserted else { continue }
            output.append(row)
            if !row.more && branch(row.key).expanded { push(row.key, row.depth + 1) }
        }
        return output
    }
}
