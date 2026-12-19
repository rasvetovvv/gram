package androidcompat

import (
	"net/http"
	"net/url"
	"strconv"
	"strings"
)

func camel(name string)string{parts:=strings.Split(name,"_");for i:=1;i<len(parts);i++{if parts[i]!=""{parts[i]=strings.ToUpper(parts[i][:1])+parts[i][1:]}};return strings.Join(parts,"")}
func camelObject(value any)any{switch v:=value.(type){case map[string]any:result:=Object{};for k,item:=range v{result[camel(k)]=camelObject(item)};return result;case []any:result:=[]any{};for _,item:=range v{result=append(result,camelObject(item))};return result;default:return value}}
func pageInfo(hasMore bool,cursor any)Object{return Object{"hasMore":hasMore,"nextCursor":cursor,"limit":100}}
func(s *Server)absolute(value any)any{raw:=text(value);if strings.HasPrefix(raw,"/")&&!strings.HasPrefix(raw,"//"){return s.publicOrigin+raw};if raw==""{return nil};return raw}
func(s *Server)nativePerson(user Object)Object{p:=person(user);p["avatarUrl"]=s.absolute(user["avatar_url"]);p["isOnline"]=boolean(user["is_online"]);p["isFollowing"]=boolean(user["is_following"]);p["isViewer"]=boolean(user["is_me"]);p["fromTelegram"]=false;p["lastSeen"]=user["last_seen_at"];return p}
func (s *Server) profile(user Object) Object {
	// GRAM fields with these names can have different types in Preview. In particular,
	// profile_views is a count in GRAM and a structured analytics object in Preview.
	p := Object{
		"id": user["id"], "username": user["username"], "displayName": user["display_name"],
        "isBot": boolean(user["is_bot"]), "botDescription": user["bot_description"], "botCommands": array(user["bot_commands"]),
		"avatarUrl": s.absolute(user["avatar_url"]), "coverUrl": s.absolute(user["cover_url"]),
		"bio": text(user["bio"]), "premium": boolean(user["is_premium"]),
		// The native renderer gates style on premiumStatus.isActive, separately
		// from the historical premium badge. Both reflect GRAM's entitlement.
		"premiumStatus": Object{"isActive": boolean(user["is_premium"])},
		"profilePalette": palette.render(user["profile_color"]), "profileStyle": renderProfileStyle(user),
		"location": user["location"], "website": user["website_url"], "birthDate": user["birthday"],
		"joinedAt": user["joined_at"], "lastSeenAt": user["last_seen_at"],
		"usernameAliases": array(user["related_usernames"]), "links": profileLinks(user),
		"interests": array(user["interests"]),
		"isViewer": boolean(user["is_me"]), "isFollowing": boolean(user["is_following"]),
		"isPrivate": boolean(user["is_private"]), "isOnline": boolean(user["is_online"]),
		"followRequestSent": boolean(user["follow_requested"]), "isBlockedByViewer": boolean(user["is_blocked"]),
		"showOnlineStatus": !boolean(user["presence_hidden"]),
		"rating": Object{"level": number(user["rating_level"]), "xp": number(user["rating_points"]),
			"levelXp": 0, "nextLevelXp": number(user["rating_next_level_at"])},
	}
	p["badges"], p["selfBadges"], p["badgePoints"] = profileBadges(user)
	p["profileCover"] = s.profileCover(user)
	if cosmetics := ringCosmetics(user); cosmetics != nil {
		p["cosmetics"] = cosmetics
	}
	p["profileMusic"] = s.profileMusic(user)
	p["emojiStatus"] = user["status_emoji"]
	if boolean(user["paid_subscription_enabled"]) || boolean(user["is_subscribed"]) {
		p["subscription"] = Object{"enabled": boolean(user["paid_subscription_enabled"]),
			"priceStars": user["subscription_price_stars"], "isSubscribed": boolean(user["is_subscribed"])}
	}
	p["verificationBadge"] = verificationBadge(user)
	p["statusGift"] = s.statusGift(user["name_gift"])
	p["anonymousNumber"] = user["anonymous_number"]
	if views := user["profile_views"]; views != nil {
		p["profileViews"] = Object{"totalCount": number(views)}
	}
	if integer(user["streak_days"]) > 0 {
		p["streak"] = Object{"current": number(user["streak_days"]), "longest": number(user["streak_best"]),
			"totalDays": number(user["streak_total"]), "status": "ACTIVE"}
	}
	p["giftShowcase"], p["giftCoverLayout"] = s.profileGifts(user)
	if canView, ok := user["can_view_content"].(bool); ok {
		p["canViewContent"] = canView
	}
	for _, key := range []string{"followers_count", "following_count", "posts_count", "stories_count", "gifts_count", "registration_number"} {
		p[camel(key)] = number(user[key])
	}
	if note := text(user["note"]); note != "" {
		p["note"] = Object{"text": note}
	}
	if balance := user["stars_balance"]; balance != nil {
		wallet := Object{"stars": number(balance)}
		if gifts, layout := s.profileGifts(Object{"stickers": user["balance_stickers"]}); len(gifts) > 0 {
			wallet["card"] = Object{"gifts": gifts, "layout": layout}
		}
		p["wallet"] = wallet
	}
	return p
}

func (s *Server) post(value Object) Object {
	user := object(value["author"])
	author := Object{
		"id": user["id"], "username": user["username"], "displayName": user["display_name"],
		// GRAM computes can_edit strictly as post.author_id == viewer.id, including channel posts.
		"isViewer": boolean(value["can_edit"]), "isFollowing": boolean(user["is_following"]),
		"avatarUrl": s.absolute(user["avatar_url"]), "premium": boolean(user["is_premium"]),
		"profilePalette": palette.render(user["profile_color"]),
		"verificationBadge": verificationBadge(user), "statusGift": s.statusGift(user["name_gift"]),
	}
	p := Object{
		"id": value["id"], "content": text(value["content"]), "author": author,
		"createdAt": value["created_at"], "editedAt": value["edited_at"],
		"imageUrl": s.previewMedia(value["image_url"]), "videoUrl": s.previewMedia(value["video_url"]),
		"starsTotal": number(value["stars_count"]), "likedByViewer": boolean(value["is_liked"]),
		"repostedByViewer": boolean(value["is_reposted"]), "bookmarkedByViewer": boolean(value["is_bookmarked"]),
		"viewedByViewer": boolean(value["viewed_by_me"]), "pinned": boolean(value["is_pinned"]),
		"notificationsMuted": boolean(value["is_muted"]), "isNsfw": boolean(value["sensitive"]),
	}
	images := []any{}
	for _, image := range array(value["image_urls"]) {
		if media := s.previewMedia(image); media != nil {
			images = append(images, media)
		}
	}
	p["imageUrls"], p["imageThumbs"] = images, images
	for _, name := range []string{"likes_count", "comments_count", "reposts_count", "bookmarks_count", "views_count", "unique_views_count"} {
		p[camel(name)] = number(value[name])
	}
	if music := object(value["music"]); len(music) > 0 {
		p["music"] = Object{"title": music["title"], "artist": music["artist"],
			"coverUrl": s.absolute(music["cover_url"]), "externalUrl": music["external_url"]}
	}
	if poll := object(value["poll"]); len(poll) > 0 {
		options := []any{}
		for _, option := range array(poll["options"]) {
			v := object(option)
			options = append(options, Object{"id": pollIndex(v["index"]), "text": v["text"], "votes": number(v["votes"])})
		}
		p["poll"] = Object{"id": value["id"], "options": options, "totalVotes": number(poll["total_votes"]),
			"votedOptionId": pollIndex(poll["my_choice"]), "isExpired": boolean(poll["is_expired"]), "expiresAt": poll["expires_at"]}
	}
	return p
}

func pollIndex(value any) any {
	switch n := number(value).(type) {
	case int64:
		return strconv.FormatInt(n, 10)
	case int:
		if value != nil {
			return strconv.Itoa(n)
		}
	}
	return nil
}

func(s *Server)socialRoute(w http.ResponseWriter,r *http.Request,path string,body Object)bool{
	if s.presenceRoute(w,r,path){return true}
	if s.giftActionRoute(w,r,path,body){return true}
	if s.storyRoute(w,r,path,body){return true}
	if s.profileSocialRoute(w,r,path,body){return true}
	if s.profileMoreRoute(w,r,path,body){return true}
	if s.profileExtrasRoute(w,r,path,body){return true}
	if s.organizationRoute(w,r,path,body){return true}
	if s.postSystemRoute(w,r,path,body){return true}
	if s.botRoute(w,r,path,body){return true}
	method:=r.Method
	switch{
	case path=="/api/edges"&&method=="GET":s.wrap(w,200,Object{"bridges":[]any{},"edges":[]any{}});return true
	case path=="/api/ads/config"&&method=="GET":s.wrap(w,200,Object{"config":Object{"enabled":false,"feedFrequency":0,"admob":nil,"premiumTrial":nil}});return true
	case path=="/api/premium/winback"&&method=="GET":s.wrap(w,200,Object{"offer":nil});return true
	case path=="/api/social/following/quick-access"&&method=="GET":
		me,ok:=s.call(w,r,"GET","/api/users/me",nil);if !ok{return true};res,ok:=s.call(w,r,"GET","/api/users/"+url.PathEscape(text(object(me.data)["username"]))+"/following",nil);if ok{users:=[]any{};for _,u:=range array(res.data){users=append(users,s.nativePerson(object(u)))};s.wrap(w,200,Object{"users":users})};return true
	case path=="/api/social/people-you-may-know"&&method=="GET":
		res,ok:=s.call(w,r,"GET","/api/users/recommended",nil);if ok{users:=[]any{};for _,u:=range array(res.data){users=append(users,s.nativePerson(object(u)))};s.wrap(w,200,Object{"people":users,"users":users})};return true
	case path=="/api/social/streak/check-in"&&method=="POST":
		res,ok:=s.call(w,r,"GET","/api/users/me",nil);if ok{v:=object(res.data);s.wrap(w,200,Object{"streak":Object{"current":number(v["streak_days"]),"longest":number(v["streak_best"]),"totalDays":number(v["streak_total"]),"status":"ACTIVE","lastCheckInDate":nil},"leveledUp":false,"alreadyToday":boolean(v["streak_today"])})};return true
	case path=="/api/account/privacy/rules"&&method=="GET":
		s.readPrivacyRules(w,r);return true
	case path=="/api/account/privacy/rules"&&method=="PUT":
		s.savePrivacyRule(w,r,body);return true
	case path=="/api/account/activity"&&method=="GET":
		res,ok:=s.call(w,r,"GET","/api/auth/sessions",nil);if ok{activities:=[]any{};for _,entry:=range array(res.data){v:=object(entry);activities=append(activities,Object{"id":v["id"],"type":"LOGIN","actionLabel":"Вход в GRAM","ipAddress":v["ip_address"],"userAgent":v["user_agent"],"createdAt":v["created_at"]})};s.wrap(w,200,Object{"activities":activities})};return true
	case path=="/api/economy/stars/balance"&&method=="GET":
		res,ok:=s.call(w,r,"GET","/api/stars/wallet",nil);if ok{s.wrap(w,200,Object{"starsBalance":number(object(res.data)["balance"]),"currency":"STARS"})};return true
	case path=="/api/economy/stars/transactions"&&method=="GET":
		res,ok:=s.call(w,r,"GET","/api/stars/transactions",nil);if !ok{return true};items:=[]any{};for _,item:=range array(res.data){v:=object(item);items=append(items,Object{"id":v["id"],"amount":v["amount"],"title":v["description"],"subtitle":object(v["counterparty"])["display_name"],"imageUrl":s.absolute(object(v["counterparty"])["avatar_url"]),"kind":v["kind"],"createdAt":v["created_at"]})};s.wrap(w,200,Object{"items":items,"nextCursor":nil,"hasMore":false});return true
	case path=="/api/economy/stars/gift"&&method=="POST":
		res,ok:=s.call(w,r,"POST","/api/stars/send",Object{"to_username":body["username"],"amount":body["amount"]});if ok{s.wrap(w,200,Object{"starsBalance":object(res.data)["balance"]})};return true
	case path=="/api/economy/stars/packs"&&method=="GET":
		res,ok:=s.call(w,r,"GET","/api/stars/packages",nil);if !ok{return true};wallet,ok:=s.call(w,r,"GET","/api/stars/wallet",nil);if !ok{return true};packs:=[]any{};for _,item:=range array(res.data){v:=object(item);packs=append(packs,Object{"id":v["slug"],"stars":v["stars"],"bonus":0,"priceMajor":v["price_fiat"],"googlePlayProductId":nil,"popular":false,"prices":[]any{}})};s.wrap(w,200,Object{"packs":packs,"currency":"UAH","starsBalance":object(wallet.data)["balance"],"rollypay":Object{"enabled":false,"allowedInPlayApp":false}});return true
	case path=="/api/account/profile"&&method=="PATCH":
		s.updateAccountProfile(w,r,body);return true
	case path=="/api/account/sessions"&&method=="GET":
		res,ok:=s.call(w,r,"GET","/api/auth/sessions",nil);if ok{s.wrap(w,200,Object{"sessions":camelObject(res.data)})};return true
	case path=="/api/account/privacy"&&method=="PATCH":
		// Language and screenshot alerts live in the account preferences (native_extras).
		prefs:=Object{};if v,found:=body["screenshotAlertEnabled"].(bool);found{prefs["screenshot_alerts"]=v};if lang:=strings.ToLower(text(body["language"]));lang!=""{prefs["language"]=lang}
		if len(prefs)>0{if _,ok:=s.call(w,r,"PATCH","/api/users/me/preferences",prefs);!ok{return true}}
		payload:=Object{};for from,to:=range map[string]string{"showOnlineStatus":"show_online","isPrivate":"private_account","hideReadTime":"ghost_read"}{if value,found:=body[from];found{payload[to]=value}};for from,to:=range map[string]string{"messagePolicy":"who_can_message","groupInvitePolicy":"who_can_add_to_groups"}{if value,found:=body[from];found{payload[to]=strings.ToLower(text(value))}};res,ok:=s.call(w,r,"PATCH","/api/users/me/settings",payload);if ok{s.wrap(w,200,Object{"ok":true,"settings":camelObject(res.data)})};return true
	case strings.HasPrefix(path,"/api/social/users/"):
		return s.userRoute(w,r,strings.TrimPrefix(path,"/api/social/users/"),body)
	case strings.HasPrefix(path,"/api/social/gifts/")&&strings.HasSuffix(path,"/status")&&method=="POST":
		id := strings.TrimSuffix(strings.TrimPrefix(path,"/api/social/gifts/"),"/status")
		s.toggleStatusGift(w,r,id);return true
	case strings.HasPrefix(path,"/api/social/gifts/")&&method=="GET":
		return s.giftDetailsRoute(w,r,strings.TrimPrefix(path,"/api/social/gifts/"))
	case path=="/api/social/feed"&&method=="GET":
		query:=url.Values{};if r.URL.Query().Get("following")=="1"{query.Set("mode","following")};res,ok:=s.call(w,r,"GET","/api/feed?"+query.Encode(),nil);if ok{posts:=[]any{};for _,post:=range array(res.data){posts=append(posts,s.post(object(post)))};s.wrap(w,200,Object{"feed":posts,"pageInfo":pageInfo(false,nil)})};return true
	case path=="/api/social/posts"&&method=="POST":
		s.publishPost(w,r,body);return true
	case strings.HasPrefix(path,"/api/social/posts/"):
		return s.postRoute(w,r,strings.TrimPrefix(path,"/api/social/posts/"),body)
	case path=="/api/social/notifications"&&method=="GET":
		s.readNotifications(w,r);return true
	case path=="/api/social/notifications/unread-count"&&method=="GET":
		res,ok:=s.call(w,r,"GET","/api/notifications/unread-count",nil);if ok{s.wrap(w,200,Object{"unreadCount":number(object(res.data)["unread_count"])})};return true
	case path=="/api/social/notifications"&&method=="PATCH":
		upstream:="/api/notifications/read-all";if text(body["mode"])=="single"{id:=text(body["notificationId"]);if !identifier.MatchString(id){s.fail(w,400,"INVALID_REQUEST","Некорректное уведомление");return true};upstream="/api/notifications/"+id+"/read"};_,ok:=s.call(w,r,"POST",upstream,nil);if ok{s.wrap(w,200,Object{"ok":true})};return true
	case path=="/api/premium/status"&&method=="GET":
		s.readPremiumStatus(w,r);return true
	case path=="/api/premium/features"&&method=="GET":
		res,ok:=s.call(w,r,"GET","/api/premium/plan",nil);if ok{v:=object(res.data);s.wrap(w,200,Object{"features":camelObject(v["benefits"]),"price":v["price_fiat"],"currency":v["fiat_currency"],"periodDays":v["period_days"],"starsPrice":v["price_stars"],"productId":nil})};return true
	case path=="/api/premium/stars"&&method=="POST":
		s.purchasePremiumStars(w,r);return true
	case path=="/api/social/search"&&method=="GET":
		res,ok:=s.call(w,r,"GET","/api/search?q="+url.QueryEscape(r.URL.Query().Get("q")),nil);if ok{v:=object(res.data);users:=[]any{};for _,u:=range array(v["people"]){users=append(users,s.nativePerson(object(u)))};s.wrap(w,200,Object{"users":users,"posts":[]any{},"communities":camelObject(v["communities"]),"pageInfo":pageInfo(false,nil)})};return true
	}
	return false
}

func(s *Server)userRoute(w http.ResponseWriter,r *http.Request,suffix string,body Object)bool{
	parts:=strings.Split(suffix,"/");username:=strings.TrimPrefix(parts[0],"@");if username==""||len(username)>64{s.fail(w,400,"INVALID_REQUEST","Некорректный пользователь");return true};target:="/api/users/"+url.PathEscape(username)
	if len(parts)==1&&r.Method=="GET"{s.readProfile(w,r,target);return true}
	if len(parts)==2{
		action:=parts[1]
		if action=="message"&&r.Method=="POST"{res,ok:=s.call(w,r,"POST","/api/chats/direct/"+url.PathEscape(username),nil);if ok{s.wrap(w,200,Object{"conversationId":object(res.data)["id"],"conversation":conversation(object(res.data))})};return true}
		if action=="follow"&&(r.Method=="POST"||r.Method=="DELETE"){s.changeProfileFollow(w,r,target);return true}
		if action=="block"&&(r.Method=="POST"||r.Method=="DELETE"){_,ok:=s.call(w,r,r.Method,target+"/block",nil);if ok{s.wrap(w,200,Object{"ok":true,"isBlocked":r.Method=="POST"})};return true}
		if (action=="followers"||action=="following")&&r.Method=="GET"{res,ok:=s.call(w,r,"GET",target+"/"+action,nil);if ok{users:=[]any{};for _,u:=range array(res.data){users=append(users,s.nativePerson(object(u)))};s.wrap(w,200,Object{"users":users})};return true}
		if (action=="posts"||action=="replies")&&r.Method=="GET"{route:=target+"/replies";if action=="posts"{route="/api/feed?author="+url.QueryEscape(username)};res,ok:=s.call(w,r,"GET",route,nil);if ok{posts:=[]any{};for _,p:=range array(res.data){posts=append(posts,s.post(object(p)))};s.wrap(w,200,Object{"posts":posts,"replies":[]any{},"pageInfo":pageInfo(false,nil)})};return true}
		if action=="gifts"&&r.Method=="GET"{s.readProfileGifts(w,r,username);return true}
		if action=="stories"&&r.Method=="GET"{s.readProfileStories(w,r,target);return true}
		if action=="profile-gifts-showcase"&&r.Method=="GET"{res,ok:=s.call(w,r,"GET",target,nil);if ok{gifts,_:=s.profileGifts(object(res.data));s.wrap(w,200,Object{"showcase":gifts})};return true}
	}
	s.fail(w,501,"NOT_IMPLEMENTED","Это действие профиля ещё подключается");return true
}
func(s *Server)postRoute(w http.ResponseWriter,r *http.Request,suffix string,body Object)bool{
	parts:=strings.Split(suffix,"/");id:=parts[0];if !identifier.MatchString(id){s.fail(w,400,"INVALID_REQUEST","Некорректная публикация");return true};target:="/api/feed/"+id
	if len(parts)==1{if r.Method=="GET"||r.Method=="PATCH"{var payload any;if r.Method=="PATCH"{payload=Object{"content":body["content"],"preserve_link":true}};res,ok:=s.call(w,r,r.Method,target,payload);if ok{s.wrap(w,200,Object{"post":s.post(object(res.data))})};return true};if r.Method=="DELETE"{_,ok:=s.call(w,r,"DELETE",target,nil);if ok{s.wrap(w,200,Object{"ok":true})};return true}}
	if len(parts)==2{action:=parts[1];if action=="like"||action=="bookmark"||action=="repost"||action=="view"{res,ok:=s.call(w,r,r.Method,target+"/"+action,nil);if ok{s.wrap(w,200,camelObject(res.data))};return true}}
	s.fail(w,501,"NOT_IMPLEMENTED","Это действие публикации ещё подключается");return true
}
