import Foundation

// Compiled with the same Swift models as the phone, with no UI, account or network.
@main enum PostChecks {
    static func main() throws {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        let detail = #"{"id":"1","design_slug":"pepe","is_owned_by_me":true,"can_upgrade":true,"sender_hidden":true,"sender":{"username":"secret"},"owner_username":"me","provenance":[{"event":"minted","from_user":null}],"transfer_fee_stars":25,"auction_id":null}"#
        let collectible = try decoder.decode(GiftSummary.self, from: Data(detail.utf8))
        precondition(collectible.senderLabel == "Анонимно" && collectible.transferFeeStars == 25)
        precondition(collectible.provenance?.first?.event == "minted" && collectible.canUseInCraft)
        let candidates = [
            GiftSummary(id: "2", isOwnedByMe: true, designSlug: "pepe", canUpgrade: true),
            GiftSummary(id: "3", isOwnedByMe: false, designSlug: "pepe", canUpgrade: true),
            GiftSummary(id: "4", isOwnedByMe: true, designSlug: "cap", canUpgrade: true),
            GiftSummary(id: "5", isOwnedByMe: true, designSlug: "pepe", canUpgrade: true, auctionId: "a"),
            GiftSummary(id: "6", isOwnedByMe: true, designSlug: "pepe", canUpgrade: true, salePriceStars: 1),
            collectible
        ]
        let ids = collectible.craftCandidates(in: candidates).map(\.id)
        precondition(ids == ["1", "2"] && (0...5).map { GiftCraftInput.chance(for: $0) } == [0,20,45,70,95,0])
        let requests = JSONEncoder()
        requests.keyEncodingStrategy = .convertToSnakeCase
        let listing = try JSONSerialization.jsonObject(with: requests.encode(GiftListing(priceStars: nil))) as! [String:Any]
        precondition(listing["price_stars"] is NSNull)
        let craft = try JSONSerialization.jsonObject(with: requests.encode(GiftCraftInput(giftIds: ids, target: "pepe"))) as! [String:Any]
        precondition(craft["gift_ids"] as? [String] == ids)
        let lotJSON = #"{"id":"lot","lot":{"gift_id":"g1","name":"Ring","serial_number":10,"price_stars":75,"owner":{"username":"seller"},"design_slug":"ring"},"seller":{"username":"seller"},"next_min_bid":79,"bids_count":1,"status":"active","ends_at":"2030-01-03T11:00:00Z","is_mine":false,"leading":false,"bids":[]}"#
        let exampleAuction = try decoder.decode(AuctionLot.self, from: Data(lotJSON.utf8))
        precondition(!exampleAuction.mayBid(78) && exampleAuction.mayBid(79) && !exampleAuction.cancellable)
        precondition(exampleAuction.lot.preview.salePriceStars == nil)
        let offerJSON = #"{"id":"o1","gift_id":"g1","buyer":{"username":"buyer"},"amount_stars":58,"held_stars":58,"status":"pending","expires_at":"2000-01-01T10:00:00Z"}"#
        let pendingOffer = try decoder.decode(GiftOffer.self, from: Data(offerJSON.utf8))
        precondition(pendingOffer.heldStars == 58 && !pendingOffer.pending && pendingOffer.statusLabel == "Срок истёк")
        let bidJSON = #"{"id":"m1","gift_offer":{"id":"a","amount_stars":15,"status":"accepted"}}"#
        let messageOffer = try decoder.decode(Message.self, from: Data(bidJSON.utf8))
        precondition(messageOffer.giftOffer?.amountStars == 15 && messageOffer.giftOffer?.pending == false)
        let shelfJSON = #"{"limit":1,"slots":[],"badges":[{"badge":{"id":"b1","slug":"author","title":"Автор","qualification":"Первая запись","points":10},"earned":true},{"badge":{"id":"b2","slug":"og","title":"OG"},"earned":false},{"badge":{"id":"b3","slug":"writer","title":"Писатель"},"earned":true}]}"#
        let shelf = try decoder.decode(BadgeShelf.self, from: Data(shelfJSON.utf8))
        precondition(shelf.toggling("og", in: []).isEmpty)
        let selected = shelf.toggling("author", in: [])
        precondition(selected == ["author"] && shelf.toggling("writer", in: selected) == selected)
        precondition(shelf.toggling("author", in: selected).isEmpty)
        let userJSON = ##"{"id":"u","username":"owner","theme_from":"#ff1234","theme_to":"#aa0123","profile_decoration":"crown","extra_tags":["one"],"stickers":[{"gift":{"id":"g"},"x":0.2,"y":0.8,"scale":1.5,"rotation":-12}],"badges":[{"id":"b","slug":"og","title":"OG","visible_in_profile":false}]}"##
        var wearer = try decoder.decode(User.self, from: Data(userJSON.utf8))
        precondition(wearer.themeFrom == "#ff1234" && wearer.profileDecoration == "crown" && wearer.displayedBadges.isEmpty)
        let sticker = wearer.stickers![0]
        let placementEncoder = JSONEncoder()
        placementEncoder.keyEncodingStrategy = .convertToSnakeCase
        let position = try JSONSerialization.jsonObject(with: placementEncoder.encode(sticker.placement)) as! [String: Any]
        precondition(position["gift_id"] as? String == "g" && position["rotation"] as? Int == -12)
        let hidden = GiftSummary(id: "hidden", rarity: "mythic", hiddenInProfile: true)
        let featured = GiftSummary(id: "best", rarity: "legendary")
        precondition(wearer.identityGift(in: [hidden, featured])?.id == "best")
        wearer.nameGift = sticker.gift
        precondition(wearer.identityGift(in: [featured])?.id == "g")
        let rich = GramText("**Всем *привет***, @Lena! #Дизайн\n[Канал](https://imlarp.xyz/ch/gram_studio) \u{60}@ignored\u{60}")
        precondition(rich.parts.compactMap(\.url).count == 3)
        precondition(rich.card?.kind == .channel)
        precondition(GramText("a@b.test").card == nil)
        precondition(GramText("https://imlarp.xyz.bad.test/c/demo").card?.kind == .external)
        precondition(GramText("(imlarp.xyz/c/demo).").card?.kind == .community)
        precondition(GramText("https://imlarp.xyz/profile/@Lena").card?.key == "lena")
        precondition(GramText("@Lena").card?.kind == .profile)
        precondition(GramText("#Подарки").card?.key == "подарки")
        precondition(GramText("/tags/Подарки").card?.kind == .tag)
        precondition(GramText("https://imlarp.xyz/post/one?x=1#here").card?.url.fragment == "here")
        precondition(GramText("https://test.com/a(b)").card?.url.path == "/a(b)")
        precondition(GramText("__подчёркнуто__ ~~зачёркнуто~~ *курсив*").parts.first?.styles.contains(.underline) == true)
        precondition(GramText("**жирный *курсив* текст**").parts.contains { $0.styles.contains([.bold,.italic]) })
        precondition(GramText("\u{60}https://imlarp.xyz/post/abc\u{60}").card == nil)
        let samples: [(String, GramLink.Kind)] = [
            ("/chats?chat=ab-12",.chat), ("/chats?filter=archived",.archive), ("/join/a_B-2",.invite),
            ("/gift/ab",.gift), ("/gift/auction/ab",.auction), ("/gift/release/ab",.release),
            ("/communities/demo",.community), ("/organizations/id",.organization), ("/post/id",.post),
            ("/u/lena",.profile), ("/c/demo",.community), ("/ch/studio",.channel)
        ]
        for (sample, kind) in samples {
            precondition(GramText(sample).card?.kind == kind, "Failed link \(sample)")
        }
        for page in GramLink.pageNames.keys {
            let path = "/" + page
            let link = GramText("imlarp.xyz" + path).card
            precondition(link?.kind == .page && link?.key == page, "Full path \(path)")
            if !page.isEmpty { precondition(GramText(path).card?.key == page, "Short path \(path)") }
        }
        let channelJSON = #"{"id":"ch1","kind":"channel","is_group":true,"is_public":true,"channel_handle":"ch_updates","can_publish":false,"channel_reactions":true}"#
        var channel = try decoder.decode(Chat.self, from: Data(channelJSON.utf8))
        precondition(channel.isChannel && !channel.writable && channel.allowsReactions)
        precondition(channel.channelLink?.path == "/ch/ch_updates")
        channel.isPublic = false
        channel.inviteCode = "invite"
        precondition(channel.channelLink == nil)
        channel.canPublish = true
        channel.channelReactions = false
        precondition(channel.writable && !channel.allowsReactions && channel.channelLink?.path == "/join/invite")
        precondition(ChannelDraft.validHandle("studio_news") && !ChannelDraft.validHandle("12345"))
        precondition(!ChannelDraft.validHandle("short/other") && !ChannelDraft.validHandle("abcd"))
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
        precondition(result.broadcasts == nil && result.channels[0].publishes)
        let split = #"{"conversations":[],"people":[],"channels":[{"kind":"channel","id":"duplicate"}],"broadcasts":[{"kind":"broadcast","id":"duplicate"}]}"#
        let destinations = try decoder.decode(PostAudience.self, from: Data(split.utf8))
        precondition(destinations.broadcasts?.first?.publishes == true)
        precondition(destinations.channels[0].destination != destinations.broadcasts?.first?.destination)
        let featuredSample = #"{"id":"a","username":"u","featured_community_slugs":["studio","studio","dev"],"featured_community_slug":"studio"}"#
        let featuredProfile = try decoder.decode(User.self, from: Data(featuredSample.utf8))
        precondition(featuredProfile.displayedCommunities == ["studio","dev"])
        let classicProfile = try decoder.decode(User.self, from: Data(#"{"id":"a","username":"u","featured_community_slug":"studio"}"#.utf8))
        precondition(classicProfile.displayedCommunities == ["studio"])
        let encodedGift = GiftPurchaseInput(slug: "rose", toUsername: nil, toCommunity: "studio", message: nil, hideMyName: false, quantity: 1)
        let communityGift = try JSONSerialization.jsonObject(with: encoder.encode(encodedGift)) as! [String: Any]
        precondition(communityGift["to_community"] as? String == "studio" && communityGift["to_username"] == nil)
        let reply = ReplyMessageInput(content: "Example", replyToId: nil, sendAs: "self")
        let signedBody = try JSONSerialization.jsonObject(with: encoder.encode(reply)) as! [String: Any]
        precondition(signedBody["send_as"] as? String == "self")
        let plainReply = ReplyMessageInput(content: "Hello", replyToId: nil)
        let plainBody = try JSONSerialization.jsonObject(with: encoder.encode(plainReply)) as! [String: Any]
        precondition(plainBody["send_as"] == nil)
        let signature = try decoder.decode(Message.self, from: Data(#"{"id":"test","sender_kind":"channel","sender":{"id":"bc","display_name":"News","username":""},"is_mine":true}"#.utf8))
        precondition(signature.senderKind == "channel" && signature.sender?.name == "News" && signature.isMine == true)
        let channelDraft = ChannelDraft(title: "Studio", description: "", isPublic: true, handle: "studio", reactions: nil)
        let channelBody = try JSONSerialization.jsonObject(with: encoder.encode(channelDraft)) as! [String: Any]
        precondition(channelBody["is_public"] as? Bool == true && channelBody["handle"] as? String == "studio")
        precondition(channelBody["reactions"] == nil)
        let adminEdit = ChannelDraft(title: "Studio", description: "", isPublic: nil, handle: nil, reactions: false)
        let editBody = try JSONSerialization.jsonObject(with: encoder.encode(adminEdit)) as! [String: Any]
        precondition(editBody["is_public"] == nil && editBody["handle"] == nil && editBody["reactions"] as? Bool == false)
        let messages = try decoder.decode([Message].self, from: Data(#"""
        [{"id":"m1","is_mine":true,"content":"ok","pinned":true},
         {"id":"m2","is_mine":false,"content":"hi"},
         {"id":"m3","is_mine":true,"gift":{"id":"g"},"content":"gift"},
         {"id":"m4","poll":{"kind":"poll","multiple":true,"voters":2,"question":"Q","options":[{"text":"A","mine":true,"votes":1},{"text":"B","mine":false,"votes":1}]}}]
        """#.utf8))
        precondition(messages[0].editable && !messages[1].editable && !messages[2].isTransferable)
        precondition(messages[3].poll?.selection(toggling: 1) == [0,1])
        precondition(messages[3].poll?.selection(toggling: 0) == [])
        let list = try decoder.decode(ConversationPoll.self, from: Data(#"{"kind":"checklist","multiple":false,"voters":1,"question":"Q","options":[{"text":"A","mine":true,"votes":1}]}"#.utf8))
        precondition(list.selection(toggling: 0) == [0])
        var history = messages
        var item = messages[1]
        item.pinned = true
        ConversationHistory.update(item, in: &history, append: true)
        precondition(history.count == 4 && history[0].pinned == false && history[1].pinned == true)
        precondition(ConversationHistory.prepend(messages, to: history).count == 4)
        let page = (0...100).map { Message(id: String($0)) }
        precondition(ConversationHistory.merge(page, tail: Array(page.dropFirst())) == page)
        precondition(ConversationHistory.merge(page, tail: messages) == messages)
        var lookup = ConversationHistory.Lookup(target: "0", before: "101")
        lookup.receive(Array(page.dropFirst()))
        precondition(!lookup.found && lookup.hasOlder && lookup.cursor == "1")
        lookup.receive([page[0]])
        precondition(lookup.found && !lookup.hasOlder && lookup.count == 101)
        let visible = lookup.applying(to: [page.last!, Message(id: "101")])
        precondition(visible.map(\.id) == (0...101).map { String($0) })
        var missing = ConversationHistory.Lookup(target: "missing", before: "101")
        missing.receive(Array(page.dropFirst()))
        missing.receive(Array(page.dropFirst()))
        precondition(!missing.found && !missing.hasOlder && missing.count == 100)
        print("History checks passed: two pages, exact message, duplicate ID, missing target and stalled cursor")
        let retry = ReplyMessageInput(content: "T", replyToId: "m", clientMessageId: "id")
        let outgoing = try JSONSerialization.jsonObject(with: encoder.encode(retry)) as! [String: Any]
        precondition(outgoing["client_message_id"] as? String == "id" && outgoing["reply_to_id"] as? String == "m")
        // Produced by the GRAM API on a throwaway SQLite database. Only test identifiers remain.
        struct Sample: Decodable {
            let post: Post
            let messages: [Message]
            let info: ChatDetails
            let folder: ChatFolder
        }
        let bytes = try Data(contentsOf: URL(fileURLWithPath: "tools/chat-fixture.json"))
        let sample = try decoder.decode(Sample.self, from: bytes)
        precondition(sample.info.chat.id == sample.folder.chatIds.first)
        precondition(sample.info.messagesCount == sample.messages.count && sample.info.members.count == 2)
        precondition(sample.messages.contains { $0.pinned == true && $0.editedAt != nil })
        precondition(sample.messages.contains { $0.voiceDurationMs == 4100 && $0.voicePeaks == [1,2,4,3] })
        precondition(sample.messages.contains { $0.poll?.options.filter(\.mine).count == 2 })
        precondition(sample.post.canEdit == true && sample.post.poll?.options.count == 2)
        let alertJSON = #"{"items":[{"kind":"like","id":"n","entity_id":"post","is_read":false,"text":null}],"next_cursor":"2026-07-12T10:00:00+00:00|key"}"#
        let alerts = try decoder.decode(AlertsPage.self, from: Data(alertJSON.utf8))
        precondition(alerts.items.first?.entityId == "post" && alerts.items.first?.isRead == false)
        precondition(alerts.nextCursor?.addingPercentEncoding(withAllowedCharacters: CharacterSet.alphanumerics)?.contains("%2B") == true)
        let total = try decoder.decode(AlertCount.self, from: Data(#"{"unread_count":128}"#.utf8))
        precondition(total.unreadCount == 128)
        let roots = try decoder.decode(CommentPage.self, from: Data(#"""
        {"has_more":true,"next_cursor":"a+b/=","comments":[
          {"id":"a","post_id":"p","content":"A","replies_count":2,"can_edit":false,"can_delete":true},
          {"id":"b","post_id":"p","content":"B","can_edit":true,"can_delete":true}]}
        """#.utf8))
        var discussion = Discussion(postID: "p", order: .top)
        discussion.receive(roots)
        precondition(discussion.path().contains("sort=top&limit=30&cursor=a%2Bb%2F%3D"))
        precondition(discussion.byID["a"]?.canEdit == false && discussion.byID["a"]?.canDelete == true)
        let child = Comment(id: "c", postId: "p", content: "C", parentId: "a", replyToDisplayName: "Original")
        let nested = Comment(id: "d", postId: "p", content: "D", parentId: "c")
        discussion.receive(CommentPage(comments: [child, child], hasMore: true, nextCursor: "two"), under: "a")
        discussion.insert(nested)
        precondition(discussion.rows.map(\.id) == ["a", "c", "d", "more-a", "b", "more-"])
        precondition(discussion.path("a") == "/api/comments/a/replies?limit=20&cursor=two")
        discussion.toggle("a")
        precondition(discussion.rows.map(\.id) == ["a", "b", "more-"])
        discussion.toggle("a")
        var changed = child
        changed.likedByMe = true
        changed.replyToDisplayName = nil
        discussion.update(changed)
        precondition(discussion.byID["c"]?.replyToDisplayName == "Original")
        precondition(discussion.remove("a") == Set(["a", "c", "d"]))
        precondition(discussion.rows.map(\.id) == ["b", "more-"] && discussion.byID.count == 1)
        let replyBody = try encoder.encode(CommentInput(content: "Reply", parentId: "b"))
        let responseFields = try JSONSerialization.jsonObject(with: replyBody) as! [String: Any]
        precondition(responseFields["parent_id"] as? String == "b")
        let privateChange = AccountSettings.change(\.showOnline, to: false)
        let onlineFields = try JSONSerialization.jsonObject(with: encoder.encode(privateChange)) as! [String: Bool]
        precondition(onlineFields == ["show_online": false])
        let alertChange = AccountSettings.change(\.notifyFollows, to: true)
        let notifyFields = try JSONSerialization.jsonObject(with: encoder.encode(alertChange)) as! [String: Bool]
        precondition(notifyFields == ["notify_follows": true])
        let commentChange = AccountSettings.change(\.commentAccess, to: "followers")
        let accessFields = try JSONSerialization.jsonObject(with: encoder.encode(commentChange)) as! [String: String]
        precondition(accessFields == ["comment_access": "followers"])
        for size in [CGSize(width: 12, height: 9), CGSize(width: 360, height: 720), CGSize(width: 900, height: 450),
                     CGSize(width: 480, height: 480), CGSize(width: 100, height: 6000)] {
            for available in [CGFloat(164), CGFloat(600)] {
                let result = PhotoSize.inline(size, available: available)
                precondition(result.width <= min(254, available, size.width) + 0.001)
                precondition(result.height <= min(306, size.height) + 0.001)
                precondition(abs(result.width / result.height - size.width / size.height) < 0.0001)
            }
        }
        for hasText in [false, true] {
            for size in [CGSize(width: 900, height: 450), CGSize(width: 360, height: 720), CGSize(width: 380, height: 380)] {
                let width = PhotoSize.bubbleWidth(size, hasText: hasText)
                for available in [CGFloat(142), CGFloat(320)] {
                    precondition(abs(min(width, available) - PhotoSize.inline(size, available: available).width) < 0.001)
                }
            }
        }
        precondition(PhotoSize.bubbleWidth(CGSize(width: 100, height: 6000), hasText: true) >= 144)
        var vertical = ReplyPull()
        vertical.track(dx: 4, dy: 16)
        vertical.track(dx: 80, dy: 88)
        precondition(!vertical.ready && vertical.displacement == 0)
        var pull = ReplyPull()
        pull.track(dx: 18, dy: 2)
        precondition(pull.horizontal && !pull.ready)
        pull.track(dx: 140, dy: 9)
        precondition(pull.ready && pull.displacement < 80)
        pull.track(dx: 12, dy: 5)
        precondition(!pull.ready)
        precondition(!pull.finish(dx: 10, dy: 2) && !pull.started)
        precondition(!vertical.finish(dx: 144, dy: 22) && !vertical.started)
        pull.track(dx: 30, dy: 2)
        precondition(pull.finish(dx: 140, dy: 1) && !pull.started && !pull.ready)
        precondition(pull.finish(dx: ReplyPull.threshold, dy: 1))
        precondition(!pull.finish(dx: -140, dy: 0))
        print("Reply gesture checks passed: direction, release, threshold, spring limit, cancellation")
        print("Photo checks passed: portrait, landscape, square, small image and tall screenshot")
        print("Preference checks passed: one-field settings patches, explicit false and audience")
        print("Discussion checks passed: nested replies, permissions, cursors, collapse, subtree deletion")
        print("Alert checks passed: entity, missing text, cursor and badge above page size")
        print("API sample passed: group info, folder, pin, edit, voice, 2 votes and post")
        print("Chat checks passed: vote, checklist, permissions, history, pin, client message id")
        print("Post checks passed: ownership, feed, pin, delete, poll expiry, edit, publication, targets")
    }
}
