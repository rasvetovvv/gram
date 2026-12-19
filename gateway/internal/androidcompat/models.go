package androidcompat

func person(user Object) Object {
	return Object{"id": user["id"], "username": user["username"], "displayName": user["display_name"], "avatarUrl": user["avatar_url"], "premium": boolean(user["is_premium"]), "emojiStatus": nil, "profilePalette": palette.render(user["profile_color"]), "verificationBadge": verificationBadge(user), "isBot": boolean(user["is_bot"]), "botDescription": user["bot_description"], "botCommands": array(user["bot_commands"]), "messageRestriction": nil}
}
func account(user Object, email string) Object {
	onboarding := any(nil)
	if boolean(user["onboarding_complete"]) {
		onboarding = user["joined_at"]
	}
	return Object{"id": user["id"], "email": email, "username": user["username"], "role": "USER", "displayName": user["display_name"], "avatarUrl": user["avatar_url"], "emailVerifiedAt": user["joined_at"], "onboardingCompletedAt": onboarding, "premium": boolean(user["is_premium"])}
}
func (s *Server) message(value Object) Object {
	var reply any
	if quote := object(value["reply_to"]); text(quote["id"]) != "" {
		reply = Object{"id": quote["id"], "content": text(quote["content"]), "authorName": text(quote["sender_name"]), "quote": nil, "media": nil}
	}
	reactions := []any{}
	for _, item := range array(value["reactions"]) {
		reaction := object(item)
		users := []any{}
		for _, user := range array(reaction["users"]) {
			users = append(users, person(object(user)))
		}
		reactions = append(reactions, Object{"emoji": text(reaction["emoji"]), "count": number(reaction["count"]), "reactedByViewer": boolean(reaction["mine"]), "users": users})
	}
	var media any
	if text(value["media_url"]) != "" {
		kind := text(value["media_kind"])
		if kind == "" {
			kind = "image"
		}
		if kind == "round" {
			kind = "circle"
		}
		media = Object{"type": kind, "url": s.previewMedia(value["media_url"]), "durationMs": value["voice_duration_ms"]}
		if kind == "voice" {
			object(media)["waveform"] = nativeWaveform(array(value["voice_peaks"]))
		}
	} else if text(value["file_url"]) != "" {
		media = Object{"type": "file", "url": s.previewMedia(value["file_url"]), "name": value["file_name"], "sizeBytes": value["file_size"]}
	}
	kind := "TEXT"
	if boolean(value["service"]) {
		kind = "SYSTEM"
	}
	var forwardedName, forwardedAvatar any
	if forwarded := object(value["forwarded_from"]); text(forwarded["id"]) != "" {
		forwardedName, forwardedAvatar = forwarded["display_name"], forwarded["avatar_url"]
	}
	// The native serializer expects PostCommentsPayload?, never a numeric count.
	return Object{"id": value["id"], "clientMessageId": value["id"], "content": text(value["content"]), "kind": kind, "createdAt": value["created_at"], "editedAt": value["edited_at"], "pinned": boolean(value["pinned"]), "sender": person(object(value["sender"])), "media": media, "replyTo": reply, "reactions": reactions, "encrypted": false, "envelopes": []any{}, "views": 0, "comments": nil, "forwardedFromName": forwardedName, "forwardedFromAvatar": forwardedAvatar, "effectId": value["effect"], "threadRootId": nil}
}
func conversation(chat Object) Object {
	kind := "DIRECT"
	if boolean(chat["is_group"]) {
		kind = "GROUP"
	}
	if text(chat["kind"]) == "channel" {
		kind = "CHANNEL"
	}
	var last any
	if detail := object(chat["last_message_detail"]); text(detail["id"]) != "" {
		last = Object{"id": detail["id"], "content": detail["content"], "createdAt": detail["created_at"], "senderId": detail["sender_id"], "isRead": boolean(detail["read"]), "pending": false, "failed": false, "media": nil, "encrypted": boolean(chat["is_secret"])}
	}
	members := []any{}
	if peer := object(chat["peer"]); text(peer["id"]) != "" {
		members = append(members, person(peer))
	}
	return Object{"id": chat["id"], "type": kind, "source": nil, "createdAt": chat["updated_at"], "isSelf": text(chat["kind"]) == "saved", "title": chat["title"], "avatarUrl": chat["avatar_url"], "memberCount": number(chat["members_count"]), "pinned": boolean(chat["pinned"]), "archived": boolean(chat["archived"]), "markedUnread": boolean(chat["marked_unread"]), "folderId": nil, "unreadCount": number(chat["unread_count"]), "muted": boolean(chat["muted"]), "draft": nil, "pinnedOrder": nil, "members": members, "lastMessage": last, "channel": nil, "streak": nil}
}
func (s *Server) snapshot(chat Object, values, members []any) Object {
	messages := []any{}
	for _, m := range values {
		messages = append(messages, s.message(object(m)))
	}
	// Even group/channel/saved snapshots have a non-null native ChatPeerPayload.
	peer := Object{}
	if p := object(chat["peer"]); text(p["id"]) != "" {
		peer = person(p)
	}
	var group any
	if text(chat["kind"]) == "group" {
		var ownerID any
		for _, member := range members {
			m := object(member)
			if boolean(m["is_owner"]) {
				ownerID = object(m["user"])["id"]
				break
			}
		}
		group = Object{"id": chat["id"], "title": chat["title"], "avatarUrl": chat["avatar_url"], "ownerId": ownerID, "memberCount": number(chat["members_count"]), "onlineCount": 0}
	}
	var channel any
	if text(chat["kind"]) == "channel" {
		channel = Object{"id": chat["id"], "title": chat["title"], "description": chat["channel_description"],
			"username": chat["channel_handle"], "avatarUrl": chat["avatar_url"], "subscribersCount": number(chat["members_count"]),
			"isMember": true, "canPost": boolean(chat["can_publish"]), "myRights": []any{}}
	}
	var cursor any
	if len(values) == 100 {
		cursor = object(values[0])["id"]
	}
	return Object{"conversationId": chat["id"], "type": conversation(chat)["type"], "source": nil, "isSelf": text(chat["kind"]) == "saved", "muted": boolean(chat["muted"]), "autoDeleteSeconds": number(chat["autodelete_seconds"]), "peer": peer, "peerState": nil, "group": group, "channel": channel, "messages": messages, "messagesPageInfo": Object{"hasMore": cursor != nil, "oldestCursor": cursor}, "theme": nil}
}
