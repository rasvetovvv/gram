import Foundation
import SwiftUI

/// Demo mode, for the screenshots CI takes on the iOS Simulator (.github/workflows/ios-ipa.yml).
/// Only the `-GRAMDemo` launch argument turns it on, so the app people install never sees it:
/// the API answers from these fixtures and nothing leaves the device except gift artwork.
/// `-GRAMScreen <name>` opens one screen straight away.
enum Demo {
    #if targetEnvironment(simulator)
    static let enabled = ProcessInfo.processInfo.arguments.contains("-GRAMDemo")
    #else
    static let enabled = false
    #endif

    static var screen: String {
        let arguments = ProcessInfo.processInfo.arguments
        guard let index = arguments.firstIndex(of: "-GRAMScreen"), arguments.indices.contains(index + 1) else { return "chats" }
        return arguments[index + 1]
    }

    static var initialSection: AppSection {
        guard enabled else { return .chats }
        switch screen {
        case "home", "forward", "viewers", "discussion": return .home
        case "explore", "community", "directory", "newcommunity", "communitygifts", "communityowner": return .explore
        case "alerts": return .alerts
        case "contacts": return .contacts
        case "settings", "profile", "centered", "peer", "appearance", "edit", "shop", "premium", "stars", "gifts", "privacy", "folders", "design": return .settings
        default: return .chats
        }
    }

    static var initialPaths: [AppSection: NavigationPath] {
        guard enabled else { return [:] }
        switch screen {
        case "directory", "newcommunity":
            if let link = GramLink(API.shared.url("/communities")) { return [.explore: NavigationPath([link])] }
        case "community", "communitygifts", "communityowner":
            if let link = GramLink(API.shared.url("/c/studio")) { return [.explore: NavigationPath([link])] }
        case "channel", "channelinfo", "reader":
            if let item = try? decoder.decode(Chat.self, from: Data(channel.utf8)) {
                return [.chats: NavigationPath([item])]
            }
        case "discussion":
            if let first = try? decoder.decode([Post].self, from: Data(posts.utf8)).first {
                return [.home: NavigationPath([first])]
            }
        case "links", "chat", "info", "group", "transfer", "voice", "keyboard", "photos", "viewer", "history":
            if let list = try? decoder.decode([Chat].self, from: Data(chats.utf8)),
               let item = list.first(where: { $0.id == (screen == "group" || screen == "info" ? "c3" : "c1") }) {
                return [.chats: NavigationPath([item])]
            }
        case "profile", "centered": return [.settings: NavigationPath(["gram"])]
        case "peer": return [.settings: NavigationPath(["lena"])]
        case "appearance": return [.settings: NavigationPath([SettingsRoute.appearance])]
        case "edit": return [.settings: NavigationPath([SettingsRoute.account])]
        case "shop": return [.settings: NavigationPath([SettingsRoute.shop])]
        case "premium": return [.settings: NavigationPath([SettingsRoute.premium])]
        case "stars": return [.settings: NavigationPath([SettingsRoute.stars])]
        case "gifts": return [.settings: NavigationPath([SettingsRoute.gifts])]
        case "folders": return [.settings: NavigationPath([SettingsRoute.folders])]
        case "design": return [.settings: NavigationPath([SettingsRoute.chatDesign])]
        case "privacy": return [.settings: NavigationPath([SettingsRoute.privacy])]
        default: break
        }
        return [:]
    }

    private static let decoder: JSONDecoder = {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return decoder
    }()

    private static var channel: String {
        let manager = screen != "reader"
        return """
        {"id":"broadcast","title":"GRAM Studio","kind":"channel","is_group":true,"members_count":248,"is_owner":\(manager),"is_public":true,"can_publish":\(manager),"can_invite":\(manager),"channel_handle":"gram_studio","channel_description":"Новости команды, процесс работы и новые функции GRAM.","channel_reactions":true,"has_discussion":true}
        """
    }

    static let studio = #"{"id":"demo-studio","slug":"studio","title":"Дизайн GRAM","is_member":true,"is_owner":false,"is_private":false,"is_paid":false,"is_verified":true,"members_count":62,"posts_count":3,"description":"Коллекция идей для интерфейса."}"#
    static let club = #"{"id":"demo-club","slug":"gram_club","title":"GRAM Club","is_member":true,"is_owner":true,"can_manage":true,"is_private":false,"is_paid":false,"is_verified":false,"members_count":3,"posts_count":3,"description":"Встречи команды GRAM","category":"Технологии","location":"Киев","website_url":"https://imlarp.xyz"}"#

    /// The fixture for a request, or nil for a 404.
    static func response(_ path: String, method: String) -> Data? {
        let route = path.components(separatedBy: "?")[0]
        if method != "GET" {
            if route == "/api/users/me/badges" || route.contains("/stickers/") { return Data(me.utf8) }
            if route == "/api/gifts/offers/offer-1/decline" { return Data(#"{"id":"offer-1","amount_stars":4500,"status":"declined"}"#.utf8) }
            if route == "/api/gifts/g1/offers" { return Data(pepe.replacingOccurrences(of: #""offers_disabled":false"#, with: #""offers_disabled":true"#).utf8) }
            if route == "/api/chats/channels" { return Data(channel.utf8) }
            if route == "/api/communities" { return Data(club.utf8) }
            if route.hasSuffix("/messages") { return Data(#"{"id":"m-new","content":"…","created_at":"2026-12-09T10:00:00Z","is_mine":true}"#.utf8) }
            return Data("{}".utf8)
        }
        let body: String?
        switch route {
        case "/api/auth/me", "/api/users/me", "/api/users/gram":
            body = screen == "centered" ? me
                .replacingOccurrences(of: #""profile_color":"violet""#, with: #""profile_color":"red","profile_layout":"centered","profile_tint":"card","profile_decoration":"cat_ears""#)
                .replacingOccurrences(of: #""card_frame":"gold""#, with: #""card_frame":"neon""#)
                .replacingOccurrences(of: #""display_name":"Вадим""#, with: #""display_name":"Летний вечер""#)
                .replacingOccurrences(of: #""avatar_ring":"laurel""#, with: #""avatar_ring":"double""#) : me
        case "/api/users/me/badges":
            body = """
            {"limit":7,"slots":["official","og","maker","pass-winter","chatter","author"],"badges":[
            \(sampleBadges.map { "{\"earned\":true,\"badge\":" + $0 + "}" }.joined(separator: ",")),
            {"earned":false,"progress":6,"target":10,"badge":{"id":"b8","slug":"writer","title":"Писатель","qualification":"Опубликовать десять записей","rarity":"rare"}}]}
            """
        case "/api/users/gram/organization":
            body = ##"{"id":"studio","name":"GRAM Studio","glyph_type":"TEXT","glyph":"G","glyph_color":"WHITE","color_from":"#5588ff","color_to":"#6633ee"}"##
        case "/api/users/me/profile-views":
            body = """
            [{"user":\(lena),"viewed_at":"2026-12-13T10:00:00Z","visits":4},{"user":null,"viewed_at":"2026-12-12T10:00:00Z","visits":2}]
            """
        case "/api/users/lena": body = lena
        case "/api/chats": body = chats
        case "/api/chats/channels/handles/gram_studio":
            body = #"{"slug":"gram_studio","available":true}"#
        case "/api/chats/broadcast/info":
            body = """
            {"chat":\(channel),"members":[{"user":\(me),"is_owner":true},{"user":\(lena),"is_owner":false,"is_channel_admin":true}],"links":[],"files":[],"media":[],"gifts":[],"messages_count":2}
            """
        case "/api/chats/broadcast/messages":
            body = """
            [{"id":"bc1","content":"Сегодня показываем обновлённую галерею. Теперь фотографии открываются прямо из канала.","media_kind":"image","media_url":"/demo/image-wide","created_at":"2026-12-13T08:00:00Z","reactions":[{"emoji":"🔥","count":24,"mine":true},{"emoji":"❤️","count":12}]},
             {"id":"bc2","sender_kind":"user","sender":\(me),"content":"Что ещё добавить в следующий выпуск? Пишите в обсуждении.","created_at":"2026-12-13T09:00:00Z"}]
            """
        case "/api/chats/folders":
            body = #"[{"id":"f1","title":"Команда","chat_ids":["c3","c2"],"unread_count":14},{"id":"f2","title":"Друзья","chat_ids":["c1","c4"],"unread_count":2}]"#
        case "/api/chats/c3/info":
            body = """
            {"chat":{"id":"c3","title":"GRAM · команда","is_group":true,"kind":"group","members_count":3,"is_owner":true,"can_invite":true},
             "members":[{"user":\(me),"is_owner":true},{"user":\(lena),"is_owner":false},{"user":\(mark),"is_owner":false}],
             "links":[],"files":[],"media":[],"gifts":[\(pepe)],"messages_count":48}
            """
        case "/api/chats/c1/info" where screen == "history":
            body = """
            {"chat":{"id":"c1","kind":"direct","peer":\(lena)},"members":[],"links":[],"files":[],"gifts":[],"messages_count":115,
             "media":[{"kind":"image","url":"/demo/image-wide","message_id":"old-photo","sender_name":"Лена","created_at":"2026-12-01T10:01:00Z"}]}
            """
        case "/api/chats/c1/info":
            body = """
            {"chat":{"id":"c1","kind":"direct","peer":\(lena)},"members":[{"user":\(lena),"is_owner":false}],"links":[],"files":[],"gifts":[],"messages_count":5,"media":[]}
            """
        case "/api/chats/c1/messages" where screen == "links":
            body = """
            [{"id":"link1","content":"**Новое** от @lena · #дизайн\\n[Читать пост](https://imlarp.xyz/post/p1)","created_at":"2026-12-13T09:00:00Z"},
             {"id":"link2","is_mine":true,"content":"[Мой подарок](https://imlarp.xyz/gift/11111111-2222-3333-4444-555555555555)","created_at":"2026-12-13T09:01:00Z"},
             {"id":"link3","content":"imlarp.xyz/c/studio","created_at":"2026-12-13T09:03:00Z"},
             {"id":"link4","content":"imlarp.xyz/ch/gram_studio","created_at":"2026-12-13T09:04:00Z"}]
            """
        case "/api/chats/channels/public/gram_studio":
            body = #"{"chat_id":"broadcast","title":"GRAM Studio","members_count":248,"is_member":false,"is_channel":true,"description":"Новости команды и приложения."}"#
        case "/api/chats/channels/public/gram_studio/posts":
            body = #"[{"id":"a","content":"Публичная запись","created_at":"2026-12-13T09:00:00Z"}]"#
        case "/api/gifts/11111111-2222-3333-4444-555555555555":
            body = pepe.replacingOccurrences(of: #""is_owned_by_me":true,"owner_username":"gram""#, with: #""is_owned_by_me":false,"owner_username":"lena","sale_price_stars":7500"#)
        case "/api/gifts/offers/incoming", "/api/gifts/g1/offers":
            body = """
            [{"id":"offer-1","gift_id":"g1","amount_stars":4500,"held_stars":4500,"buyer":\(lena),"seller":\(me),"status":"pending"}]
            """
        case "/api/gifts/offers/outgoing":
            body = """
            [{"id":"offer-2","gift_id":"g3","amount_stars":150,"held_stars":150,"buyer":\(me),"seller":\(lena),"status":"pending"}]
            """
        case "/api/gifts/market": body = "[\(market)]"
        case "/api/gifts/auctions": body = "[\(auction)]"
        case "/api/gifts/auctions/lot1": body = auction
        case "/api/gifts/g1": body = pepe
        case "/api/gifts/g2": body = cap
        case "/api/gifts/g3": body = bunny
        case "/api/gifts/g4": body = potion
        case "/api/gifts/g5": body = ring
        case "/api/gifts/g6": body = rose
        case "/api/communities": body = path.contains("mine=true") ? "[\(club)]" : "[\(studio),\(club)]"
        case "/api/communities/slug-available": body = #"{"slug":"gram_club","available":true}"#
        case "/api/communities/studio": body = screen == "communityowner" ? club : studio
        case "/api/communities/gram_club": body = club
        case "/api/communities/studio/posts", "/api/communities/gram_club/posts": body = posts
        case "/api/communities/studio/gifts", "/api/communities/gram_club/gifts": body = gifts
        case "/api/communities/gram_club/members", "/api/communities/studio/members":
            body = """
            [{"user":\(me),"role":"owner"},{"user":\(lena),"role":"admin"},{"user":\(mark),"role":"member"}]
            """
        case "/api/feed/p1":
            body = """
            {"id":"p1","author":\(me),"content":"Новая версия GRAM для iPhone","image_url":"/demo/image-wide","likes_count":128,"comments_count":14}
            """
        case "/api/chats/c1/messages" where screen == "history":
            if path.contains("before=h0") && path.contains("mark_read=false") {
                let earlier = (1...12).map { n in
                    #"{"id":"prior\#(n)","is_mine":false,"content":"Запись \#(n)","created_at":"2026-12-01T09:00:00Z"}"#
                }.joined(separator: ",")
                body = """
                [\(earlier),{"id":"then","sender":\(lena),"content":"Помнишь тот декабрь?","created_at":"2026-12-01T10:00:00Z"},
                 {"id":"old-photo","sender":\(lena),"content":"Первый снег","media_url":"/demo/image-wide","media_kind":"image","created_at":"2026-12-01T10:01:00Z"},
                 {"id":"after","sender":\(me),"is_mine":true,"content":"Помню!","created_at":"2026-12-01T10:02:00Z"}]
                """
            } else if path.contains("before=") { body = "[]" }
            else {
                let rows = (0..<100).map { n in
                    #"{"id":"h\#(n)","is_mine":\#(n % 2 == 0),"content":"Сообщение \#(n+1)","created_at":"2026-12-12T08:01:00Z"}"#
                }
                body = "[" + rows.joined(separator: ",") + "]"
            }
        case "/api/chats/c1/messages" where screen == "keyboard":
            body = """
            [{"id":"k0","sender":\(lena),"is_mine":false,"content":"Мы уже выезжаем. Встретимся на набережной у маяка?","created_at":"2026-12-12T08:40:00Z"},
             {"id":"k1","sender":\(me),"is_mine":true,"content":"Да","created_at":"2026-12-12T08:41:00Z","read":true},
             {"id":"k2","sender":\(lena),"is_mine":false,"content":"Отлично","created_at":"2026-12-12T08:42:00Z"},
             {"id":"k3","sender":\(me),"is_mine":true,"content":"Скоро?","created_at":"2026-12-12T08:43:00Z"},
             {"id":"k4","sender":\(lena),"is_mine":false,"content":"Через 10 минут","created_at":"2026-12-12T08:44:00Z"}]
            """
        case "/api/chats/c1/messages" where screen == "photos" || screen == "viewer":
            body = """
            [{"id":"f1","sender":\(lena),"is_mine":false,"media_url":"/demo/image-square","media_kind":"image","created_at":"2026-12-12T08:00:00Z"},
             {"id":"f2","sender":\(me),"is_mine":true,"media_url":"/demo/image-wide","media_kind":"image","content":"Панорама набережной. Смотри, как много места по краям.","created_at":"2026-12-12T08:01:00Z"},
             {"id":"f3","sender":\(lena),"is_mine":false,"media_url":"/demo/image-tall","media_kind":"image","created_at":"2026-12-12T08:02:00Z"}]
            """
        case "/api/chats/c3/messages":
            body = """
            [{"id":"g1","sender":\(lena),"is_mine":false,"pinned":true,"content":"Макеты готовы","created_at":"2026-12-09T08:12:00Z"},
             {"id":"g2","sender":\(mark),"is_mine":false,"created_at":"2026-12-09T09:10:00Z","poll":{"kind":"poll","question":"Когда проведём встречу?","multiple":false,
              "voters":3,"options":[{"text":"В четверг","votes":2,"mine":true},{"text":"В пятницу","votes":1,"mine":false}]}},
             {"id":"g3","sender":\(me),"is_mine":true,"created_at":"2026-12-09T09:20:00Z","poll":{"kind":"checklist","question":"К релизу","multiple":false,
              "voters":1,"options":[{"text":"Сверить макеты","votes":1,"mine":false,"done_by":\(lena)},{"text":"Собрать приложение","votes":0,"mine":false}]}}]
            """
        case "/api/feed": body = posts
        case "/api/feed/p1/comments/page":
            body = """
            {"has_more":false,"comments":[
             {"id":"a","post_id":"p1","author":\(lena),"content":"А в группах уже можно проводить опросы?","created_at":"2026-12-09T08:01:00Z","replies_count":2,"likes_count":8,"liked_by_me":true,"can_delete":true},
             {"id":"b","post_id":"p1","author":\(mark),"content":"Хочу попробовать новые папки для чатов.","created_at":"2026-12-09T08:03:00Z","likes_count":2,"can_delete":true}]}
            """
        case "/api/comments/a/replies":
            body = """
            {"has_more":false,"comments":[
             {"id":"r1","post_id":"p1","parent_id":"a","author":\(me),"content":"Да, нажми на скрепку и выбери опрос.","created_at":"2026-12-09T08:04:00Z","likes_count":3,"can_edit":true,"can_delete":true},
             {"id":"r2","post_id":"p1","parent_id":"a","author":\(mark),"content":"И чек-листы тоже есть.","created_at":"2026-12-09T08:05:00Z","can_delete":true}]}
            """
        case "/api/feed/p1/viewers": body = "[\(lena),\(mark)]"
        case "/api/feed/share-targets":
            body = #"""
            {"conversations":[{"kind":"conversation","id":"c0","is_self":true},{"kind":"conversation","id":"c1","title":"Лена","username":"lena"}],
             "people":[{"kind":"user","id":"u-mark","username":"mark","title":"Марк"}],
             "broadcasts":[{"kind":"broadcast","id":"broadcast","title":"GRAM Studio","username":"gram_studio"}],
             "channels":[{"kind":"channel","id":"n1","title":"Новости GRAM","username":"gramnews"}]}
            """#
        case "/api/notifications": body = notifications
        case "/api/notifications/page": body = "{\"items\":\(notifications),\"next_cursor\":null}"
        case "/api/notifications/unread-count": body = #"{"unread_count":2}"#
        case "/api/users/lena/notification-mute": body = #"{"muted":false}"#
        case "/api/trends": body = #"[{"tag":"gram","posts_count":1240},{"tag":"подарки","posts_count":812},{"tag":"зима","posts_count":433},{"tag":"swift","posts_count":97}]"#
        case "/api/stories/feed": body = stories
        case "/api/gifts": body = gifts
        case "/api/gifts/catalog": body = catalog
        case "/api/gifts/categories": body = #"[{"key":"new","label":"Новые","count":4},{"key":"limited","label":"Лимитированные","count":3}]"#
        case "/api/stars/wallet": body = #"{"balance":4200}"#
        case "/api/stars/transactions": body = #"[{"id":"t1","amount":-350,"description":"Подарок «Plush Pepe» для @lena","created_at":"2026-12-08T19:20:00Z"},{"id":"t2","amount":1000,"description":"Пополнение","created_at":"2026-12-07T12:00:00Z"}]"#
        case "/api/premium/plan": body = #"{"price_stars":299,"period_days":30,"stars_balance":4200,"benefits":[{"slug":"look","title":"Оформление имени","description":"Цвет, шрифт и эффект имени"},{"slug":"limits","title":"Больше лимитов","description":"Длиннее «О себе», больше ссылок и фото"}],"limits":[{"slug":"bio","title":"«О себе»","free":70,"premium":140},{"slug":"images","title":"Фото в посте","free":4,"premium":10}]}"#
        case "/api/users/me/settings": body = #"{"show_online":true,"private_account":false,"who_can_message":"everyone","show_birthday":true,"accept_gifts":true}"#
        case "/api/users/me/privacy":
            let list = ["PROFILE_PHOTO", "BIO", "GIFTS", "LAST_SEEN", "BIRTHDAY", "MESSAGES"].map {
                #"{"rule":"\#($0)","audience":"everyone","allow":[],"deny":[]}"#
            }
            body = "{\"rules\":[\(list.joined(separator: ","))]}"
        case "/api/auth/sessions": body = "[]"
        default:
            if route.hasPrefix("/api/chats/"), route.hasSuffix("/messages") { body = messages }
            else if route.hasSuffix("/following") || route.hasSuffix("/followers") { body = "[\(lena),\(mark),\(alisa)]" }
            else if route.hasSuffix("/stories") || route.hasSuffix("/replies") { body = "[]" }
            else if route.hasPrefix("/api/feed/") && route.hasSuffix("/comments") { body = "[]" }
            else { body = nil }
        }
        return body.map { Data($0.utf8) }
    }

    // MARK: Fixtures

    static let market = ##"{"gift_id":"g1","name":"Plush Pepe","serial_number":42,"price_stars":4500,"owner":{"username":"lena"},"design_slug":"plush-pepe","model":"Ninja Mike","upgraded":true,"accent":"#b186bb","backdrop_edge":"#875a91","pattern":"gear","symbol":"Gear"}"##
    static let auction = """
    {"id":"lot1","lot":\(market),"seller":{"username":"lena"},"next_min_bid":4725,"current_bid":4500,"bids_count":1,"status":"active","is_mine":false,"leading":false,"ends_at":"2030-12-15T12:00:00Z","bids":[{"id":"bid1","bidder":{"username":"mark"},"amount":4500,"created_at":"2026-12-15T12:00:00Z"}]}
    """

    static let pepe = ##"{"id":"g1","slug":"plush-pepe-42","design_slug":"plush-pepe","name":"Plush Pepe","serial_number":42,"rarity":"legendary","accent":"#b186bb","backdrop_edge":"#875a91","pattern":"gear","symbol":"Gear","pattern_color":"#54225f","model":"Ninja Mike","model_name":"Ninja Mike","upgraded":true,"value_stars":12000,"is_owned_by_me":true,"owner_username":"gram","sender_hidden":true,"received_at":"2026-12-09T09:30:00Z","edition_size":5000,"backdrop":"Plum","can_upgrade":true,"transfer_fee_stars":25,"offers_disabled":false,"provenance":[{"event":"minted","occurred_at":"2026-12-09T09:30:00Z"}]}"##
    static let cap = ##"{"id":"g2","is_owned_by_me":true,"owner_username":"gram","can_upgrade":true,"upgrade_price_stars":25,"transfer_fee_stars":25,"slug":"durovs-cap-7","design_slug":"durovs-cap","name":"Durov's Cap","serial_number":7,"rarity":"epic","accent":"#aeb85a","backdrop_edge":"#559345","pattern":"key","symbol":"Key","pattern_color":"#466a07","model":"Asterix","model_name":"Asterix","upgraded":true}"##
    static let bunny = ##"{"id":"g3","is_owned_by_me":true,"owner_username":"gram","can_upgrade":true,"upgrade_price_stars":25,"transfer_fee_stars":25,"slug":"jelly-bunny-318","design_slug":"jelly-bunny","name":"Jelly Bunny","serial_number":318,"rarity":"rare","accent":"#5c6985","backdrop_edge":"#354057","pattern":"carrot","symbol":"Carrot","pattern_color":"#030a18","model":"Sticky Red","model_name":"Sticky Red","upgraded":true}"##
    static let potion = ##"{"id":"g4","is_owned_by_me":true,"owner_username":"gram","can_upgrade":true,"upgrade_price_stars":25,"transfer_fee_stars":25,"slug":"magic-potion-90","design_slug":"magic-potion","name":"Magic Potion","serial_number":90,"rarity":"epic","accent":"#78c585","backdrop_edge":"#42a171","pattern":"piggy-bank","symbol":"Piggy Bank","pattern_color":"#006532","model":"Deep Freeze","model_name":"Deep Freeze","upgraded":true}"##
    static let ring = ##"{"id":"g5","is_owned_by_me":true,"owner_username":"gram","can_upgrade":true,"upgrade_price_stars":25,"transfer_fee_stars":25,"slug":"signet-ring-12","design_slug":"signet-ring","name":"Signet Ring","serial_number":12,"rarity":"legendary","accent":"#d08656","backdrop_edge":"#9d6531","pattern":"strawberry","symbol":"Strawberry","pattern_color":"#602901","model":"Skibidi","model_name":"Skibidi","upgraded":true}"##
    static let rose = ##"{"id":"g6","is_owned_by_me":true,"owner_username":"gram","can_upgrade":true,"upgrade_price_stars":25,"transfer_fee_stars":25,"slug":"eternal-rose","design_slug":"eternal-rose","name":"Eternal Rose","serial_number":1,"rarity":"rare","accent":"#1c1c26","backdrop_edge":"#08080a","upgraded":false,"message":"С днём рождения!"}"##

    static let sampleBadges: [String] = [
        ("official", "Официальный", "legendary"), ("og", "Первопроходец", "rare"),
        ("maker", "Создатель", "epic"), ("pass-winter", "Снежинка", "rare"),
        ("chatter", "Собеседник", "common"), ("author", "Автор", "common"), ("gifter", "Даритель", "rare")
    ].map { slug, title, rarity in
        #"{"id":"\#(slug)","slug":"\#(slug)","title":"\#(title)","rarity":"\#(rarity)","description":"Достижение профиля GRAM","issuer":"GRAM","points":25}"#
    }

    static let me = """
    {"id":"u-me","username":"gram","display_name":"Вадим","is_verified":true,"verified":true,"is_premium":true,"is_online":true,"is_me":true,
     "profile_color":"violet","name_font":"unbounded","name_effect":"shimmer","avatar_ring":"laurel","card_frame":"gold","card_pattern":"aurora",
     "name_plate":"none","profile_effect":"snow","level_color":"gold","rating_level":12,"streak_days":37,"name_marks":["crown","flame","code"],
     "followers_count":1280,"following_count":312,"posts_count":48,"bio":"Делаю GRAM. Подарки, звёзды и красивые профили.","location":"Москва",
     "featured_community_slugs":["gram_club"],"website_url":"https://imlarp.xyz","telegram_url":"https://t.me/gram","joined_at":"2025-03-14T10:00:00Z","registration_number":7,
     "status_emoji":"🚀","status_text":"запускаем iOS","stars_balance":4200,"profile_views":356,"wall_enabled":true,"wall_count":3,"can_post_on_wall":true,
     "name_gift":\(pepe),"cover_gifts":[\(cap),\(ring),\(potion)],"badges":[\(sampleBadges.prefix(6).joined(separator: ","))],
     "extra_tags":["gram","дизайн"],"organization":"Design","note":"На связи","is_admin":true,"can_edit_note":true,
     "rating_progress":0.65,"rating_points":6740,"rating_next_level_at":7000,"streak_best":41,"streak_today":true,
     "stickers":[{"gift":\(bunny),"x":0.14,"y":0.10,"rotation":-12,"scale":1.1},{"gift":\(rose),"x":0.90,"y":0.65,"rotation":12,"scale":0.9}],
     "balance_stickers":[{"gift":\(bunny),"x":0.66,"y":0.5,"rotation":-8,"scale":0.7}],
     "profile_links":[{"url":"https://github.com/gram","title":"GitHub"},{"url":"https://imlarp.xyz/u/gram","title":"GRAM"}]}
    """
    static let lena = ##"{"id":"u-lena","username":"lena","display_name":"Лена","is_verified":false,"is_online":true,"profile_color":"pink","name_effect":"glow","avatar_ring":"rainbow","card_frame":"frost","name_marks":["heart","camera"],"followers_count":540,"following_count":210,"posts_count":31,"bio":"Фото, кофе и котики","is_following":true,"cover_gifts":[\##(bunny)]}"##
    static let mark = ##"{"id":"u-mark","username":"mark","display_name":"Марк","is_verified":true,"is_online":false,"profile_color":"ice_blue","name_font":"pixel","name_marks":["gamepad"],"is_premium":true}"##
    static let alisa = ##"{"id":"u-alisa","username":"alisa","display_name":"Алиса","is_online":true,"profile_color":"gold","name_effect":"gold","avatar_ring":"gold"}"##

    static let chats = """
    [{"id":"c1","title":"","is_group":false,"kind":"direct","peer":\(lena),"last_message":"Спасибо за подарок! 🐸","updated_at":"2026-12-09T09:41:00Z","unread_count":2,"pinned":true},
     {"id":"c2","title":"","is_group":false,"kind":"direct","peer":\(mark),"last_message":"Скинь билд, посмотрю вечером","updated_at":"2026-12-09T08:12:00Z","unread_count":0},
     {"id":"c3","title":"GRAM · команда","is_group":true,"kind":"group","members_count":12,"last_message":"Алиса: релиз в пятницу","updated_at":"2026-12-08T22:05:00Z","unread_count":14,"muted":true},
     {"id":"c4","title":"","is_group":false,"kind":"direct","peer":\(alisa),"last_message":"Голосовое сообщение","updated_at":"2026-12-08T18:30:00Z","unread_count":0,"marked_unread":true},
     {"id":"c5","title":"Избранное","is_group":false,"kind":"saved","last_message":"Ссылка на макет","updated_at":"2026-12-07T11:00:00Z","unread_count":0}]
    """

    static let messages = """
    [{"id":"m1","chat_id":"c1","sender":\(lena),"content":"Привет! Как дела с приложением?","created_at":"2026-12-09T09:20:00Z","is_mine":false},
     {"id":"m2","chat_id":"c1","sender":\(me),"content":"Почти готово — сегодня собираю новую версию для iPhone","created_at":"2026-12-09T09:24:00Z","is_mine":true,"read":true},
     {"id":"m3","chat_id":"c1","sender":\(me),"content":"","created_at":"2026-12-09T09:30:00Z","is_mine":true,"read":true,"gift":{"id":"g1","slug":"plush-pepe-42","name":"Plush Pepe","serial_number":42,"pattern":"gear","model_name":"Ninja Mike","accent":"#b186bb","upgraded":true}},
     {"id":"m4","chat_id":"c1","sender":\(lena),"content":"Спасибо за подарок! 🐸","created_at":"2026-12-09T09:41:00Z","is_mine":false,
      "reply_to":{"id":"m2","sender_name":"Вадим","content":"Почти готово — сегодня собираю новую версию"},"reactions":[{"emoji":"❤️","count":2,"mine":true},{"emoji":"🔥","count":1,"mine":false}]}]
    """

    static let posts = """
    [{"id":"p1","author":\(me),"content":"Новая версия GRAM для iPhone: свайпы между разделами, истории и магазин подарков #gram","created_at":"2026-12-09T08:00:00Z","image_url":"/demo/image-wide","likes_count":128,"comments_count":14,"reposts_count":6,"views_count":2400,"is_liked":true,"can_edit":true,"can_delete":true,"is_pinned":true},
     {"id":"p2","author":\(lena),"content":"Какой раздел открыть первым?","can_edit":false,"poll":{"options":[{"index":0,"text":"Лента","votes":27},{"index":1,"text":"Чаты","votes":73}],"total_votes":100,"my_choice":1,"is_expired":false},"created_at":"2026-12-08T17:30:00Z","likes_count":56,"comments_count":4,"views_count":800},
     {"id":"p3","author":\(mark),"content":"Кто тоже собирает коллекцию Plush Pepe? Покажите свои модели 👇 #подарки","created_at":"2026-12-08T12:10:00Z","likes_count":31,"comments_count":22,"views_count":640}]
    """

    static let notifications = """
    [{"id":"n1","kind":"gift","entity_id":"g3","actor":\(lena),"text":"Лена подарила вам «Jelly Bunny»","created_at":"2026-12-09T09:00:00Z","is_read":false},
     {"id":"n2","kind":"like","entity_id":"p1","actor":\(mark),"text":"Марку понравилась ваша публикация","created_at":"2026-12-08T20:00:00Z","is_read":false},
     {"id":"n3","kind":"follow","actor":\(alisa),"text":"Алиса подписалась на вас","created_at":"2026-12-08T10:00:00Z","is_read":true}]
    """

    static let stories = """
    [{"author":\(lena),"stories":[{"id":"s1","title":"Снег!","media_url":"","created_at":"2026-12-09T07:00:00Z"}],"has_unseen":true},
     {"author":\(mark),"stories":[{"id":"s2","title":"","media_url":"","created_at":"2026-12-09T06:00:00Z"}],"has_unseen":true},
     {"author":\(alisa),"stories":[{"id":"s3","title":"","media_url":"","created_at":"2026-12-08T22:00:00Z"}],"has_unseen":false}]
    """

    static let gifts = "[\(pepe),\(cap),\(bunny),\(potion),\(ring),\(rose)]"

    static let catalog = """
    [{"id":"d1","slug":"santa-hat","name":"Santa Hat","rarity":"rare","price_stars":150,"accent":"#1c1c26"},
     {"id":"d2","slug":"plush-pepe","name":"Plush Pepe","rarity":"legendary","price_stars":3500,"limited":true,"remaining":120,"edition_size":5000,"accent":"#1c1c26"},
     {"id":"d3","slug":"jelly-bunny","name":"Jelly Bunny","rarity":"rare","price_stars":250,"accent":"#1c1c26"},
     {"id":"d4","slug":"magic-potion","name":"Magic Potion","rarity":"epic","price_stars":900,"accent":"#1c1c26"},
     {"id":"d5","slug":"eternal-rose","name":"Eternal Rose","rarity":"rare","price_stars":300,"accent":"#1c1c26"},
     {"id":"d6","slug":"signet-ring","name":"Signet Ring","rarity":"epic","price_stars":1200,"sold_out":true,"accent":"#1c1c26"}]
    """
}
