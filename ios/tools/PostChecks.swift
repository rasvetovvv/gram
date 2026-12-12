import Foundation

// Compiled with the same Swift models as the phone, with no UI, account or network.
@main enum PostChecks {
    static func main() throws {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        let json = #"""
        [
          {"id":"own","author":{"id":"a","username":"a"},"can_edit":true,"is_pinned":true},
          {"id":"another","author":{"id":"a","username":"a"},"can_edit":true,"is_pinned":false},
          {"id":"peer","author":{"id":"b","username":"b"},"can_edit":false,"can_delete":false,"is_bookmarked":true,
           "poll":{"options":[{"index":0,"text":"A","votes":1}],"total_votes":1,"my_choice":0,"is_expired":false,"expires_at":"2026-03-09T00:00:00Z"}},
          {"id":"blind"},
          {"id":"locked","author":{"id":"a","username":"a"},"can_edit":false}
        ]
        """#
        let rows = try decoder.decode([Post].self, from: Data(json.utf8))
        precondition(rows[0].owned(by: "a") && !rows[0].canFlag(by: "a"))
        precondition(!rows[2].owned(by: "a") && rows[2].canFlag(by: "a"))
        precondition(!rows[3].owned(by: nil) && !rows[3].canFlag(by: "a"))
        precondition(!rows[4].owned(by: "a") && !rows[4].canFlag(by: "a"))
        precondition(rows[2].poll?.myChoice == 0)
        precondition(rows[2].poll?.closed(at: .distantFuture) == true)
        precondition(rows[2].poll?.closed(at: .distantPast) == false)
        var profile = rows
        var copy = rows[1]
        copy.isPinned = true
        PostChange.updated(copy).apply(to: &profile, in: .profile)
        precondition(profile[0].id == copy.id && profile[1].isPinned == false)
        let hide = PostChange.hidden(.init(scope: "author", id: "b"))
        hide.apply(to: &profile, in: .profile)
        precondition(profile.count == rows.count)
        hide.apply(to: &profile, in: .feed)
        precondition(!profile.contains { $0.author?.id == "b" })
        PostChange.deleted("another").apply(to: &profile, in: .feed)
        precondition(!profile.contains { $0.id == copy.id })
        let encoder = JSONEncoder()
        encoder.keyEncodingStrategy = .convertToSnakeCase
        let draft = PostInput(content: "?", clientPostId: "key", pollOptions: ["A", "B"], pollDurationDays: 7)
        let payload = try JSONSerialization.jsonObject(with: encoder.encode(draft)) as! [String: Any]
        precondition(payload["client_post_id"] as? String == "key" && payload["poll_duration_days"] as? Int == 7)
        let data = try encoder.encode(PostRewrite(content: "", sensitive: true))
        let patch = try JSONSerialization.jsonObject(with: data) as! [String: Any]
        precondition(patch["preserve_link"] as? Bool == true)
        let dst = #"{"conversations":[{"kind":"conversation","id":"d","is_self":true}],"people":[],"channels":[{"kind":"channel","id":"d","title":"News"}]}"#
        let result = try decoder.decode(PostAudience.self, from: Data(dst.utf8))
        precondition(result.conversations[0].name == "Избранное")
        precondition(result.channels[0].destination != result.conversations[0].destination)
        print("Post checks passed: ownership, feed, pin, delete, poll expiry, edit, publication, targets")
    }
}
