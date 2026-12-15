import XCTest

/// Only runs on a disposable iOS simulator in -GRAMDemo mode. No login, uploads or purchases.
#if targetEnvironment(simulator)
@MainActor
final class Interactions: XCTestCase {
    private func start(_ screen: String) -> XCUIApplication {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-GRAMDemo", "-GRAMScreen", screen, "-AppleLanguages", "(en)"]
        app.launch()
        return app
    }

    private func shot(_ name: String) {
        let photo = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        photo.name = name
        photo.lifetime = .keepAlways
        add(photo)
    }

    private func point(_ app: XCUIApplication, _ x: CGFloat, _ y: CGFloat) -> XCUICoordinate {
        app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y))
    }

    // Resolve touches in the window, including buttons inside matched transition sources.
    private func center(_ element: XCUIElement, in app: XCUIApplication) -> XCUICoordinate {
        let frame = element.frame
        XCTAssertGreaterThan(frame.width, 0)
        XCTAssertGreaterThan(frame.height, 0)
        let middle = CGPoint(x: frame.midX, y: frame.midY)
        XCTAssertTrue(app.frame.contains(middle))
        return point(app, 0, 0).withOffset(CGVector(dx: middle.x - app.frame.minX, dy: middle.y - app.frame.minY))
    }

    func testChannelCreation() {
        let app = start("launcher")
        let create = app.buttons["channel.new"].firstMatch
        XCTAssertTrue(create.waitForExistence(timeout: 25))
        create.tap()
        let field = app.textFields["channel.name"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 12))
        let save = app.buttons["channel.save"].firstMatch
        XCTAssertTrue(save.waitForExistence(timeout: 6))
        XCTAssertFalse(save.isEnabled)
        field.tap()
        let intro = app.buttons["Continue"].firstMatch
        if intro.waitForExistence(timeout: 2), intro.isHittable { intro.tap() }
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 12))
        field.typeText("GRAM Studio")
        XCTAssertTrue(save.isEnabled)
        let publicAccess = app.buttons["channel.public"].firstMatch
        XCTAssertTrue(publicAccess.waitForExistence(timeout: 6))
        publicAccess.tap()
        XCTAssertFalse(save.isEnabled)
        let handle = app.textFields["channel.handle"].firstMatch
        XCTAssertTrue(handle.waitForExistence(timeout: 6))
        handle.tap()
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 12))
        handle.typeText("gram_studio")
        XCTAssertTrue(app.staticTexts["Адрес свободен"].firstMatch.waitForExistence(timeout: 10))
        shot("ChannelAddress")
        save.tap()
        XCTAssertTrue(app.buttons["chat.send"].firstMatch.waitForExistence(timeout: 15))
        shot("Publisher")
    }

    private func profileAction(_ key: String, in app: XCUIApplication) {
        let button = app.buttons[key].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 25))
        if !button.isHittable { app.swipeUp() }
        XCTAssertTrue(button.isHittable)
        button.tap()
    }

    func testProfileBadges() {
        let app = start("profile")
        profileAction("profile.badges", in: app)
        let select = app.buttons["badges.toggle.official"].firstMatch
        XCTAssertTrue(select.waitForExistence(timeout: 12))
        let save = app.buttons["badges.save"].firstMatch
        XCTAssertFalse(save.isEnabled)
        shot("BadgeShelf")
        select.tap()
        XCTAssertTrue(save.isEnabled)
        save.tap()
        XCTAssertTrue(app.buttons["profile.badges"].firstMatch.waitForExistence(timeout: 12))
        app.swipeUp()
        shot("ProfileDetails")
    }

    func testProfileStickers() {
        let app = start("profile")
        profileAction("profile.stickers", in: app)
        let remove = app.buttons["stickers.remove"].firstMatch
        XCTAssertTrue(remove.waitForExistence(timeout: 12))
        let save = app.buttons["stickers.save"].firstMatch
        XCTAssertFalse(save.isEnabled)
        shot("StickerEditor")
        remove.tap()
        XCTAssertTrue(save.isEnabled)
        save.tap()
        XCTAssertTrue(app.buttons["profile.stickers"].firstMatch.waitForExistence(timeout: 12))
    }

    private func closeGift(_ app: XCUIApplication, returningTo source: XCUIElement, shotName: String) {
        let close = app.buttons["gift.close"].firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 12))
        XCTAssertTrue(close.isHittable)
        shot(shotName)
        close.tap()
        XCTAssertTrue(close.waitForNonExistence(timeout: 10))
        XCTAssertTrue(source.waitForExistence(timeout: 10))
    }

    func testGiftCloseAfterExpansion() {
        let app = start("profile")
        let source = app.buttons["profile.nameGift"].firstMatch
        XCTAssertTrue(source.waitForExistence(timeout: 25))
        center(source, in: app).tap()
        let close = app.buttons["gift.close"].firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 12))
        XCTAssertTrue(close.isHittable)
        shot("GiftCompact")
        let startY = close.frame.midY
        XCTAssertGreaterThan(startY, app.frame.height * 0.3)
        point(app, 0.5, startY / app.frame.height).press(forDuration: 0.15, thenDragTo: point(app, 0.5, 0.08))
        XCTAssertLessThan(close.frame.midY, startY - 100)
        closeGift(app, returningTo: source, shotName: "GiftExpanded")
        shot("GiftBack")
        center(source, in: app).tap()
        closeGift(app, returningTo: source, shotName: "GiftReopened")
    }

    func testGiftsInSettings() {
        let app = start("settings")
        let badge = app.buttons["settings.nameGift"].firstMatch
        XCTAssertTrue(badge.waitForExistence(timeout: 25))
        center(badge, in: app).tap()
        closeGift(app, returningTo: badge, shotName: "SettingsNameGift")
        let cover = app.buttons["settings.cover.g2"].firstMatch
        XCTAssertTrue(cover.waitForExistence(timeout: 10))
        center(cover, in: app).tap()
        closeGift(app, returningTo: cover, shotName: "SettingsCoverGift")
    }

    func testGiftOffersInbox() {
        let app = start("gifts")
        let offers = app.buttons["collection.offers"].firstMatch
        XCTAssertTrue(offers.waitForExistence(timeout: 25))
        shot("Collection")
        offers.tap()
        let accept = app.buttons["offers.accept"].firstMatch
        XCTAssertTrue(accept.waitForExistence(timeout: 12))
        shot("IncomingOffers")
        accept.tap()
        let cancel = app.buttons["Отмена"].firstMatch
        XCTAssertTrue(cancel.waitForExistence(timeout: 10))
        cancel.tap()
        app.buttons["Исходящие"].firstMatch.tap()
        XCTAssertTrue(app.buttons["offers.cancel"].firstMatch.waitForExistence(timeout: 10))
        XCTAssertFalse(accept.exists)
        shot("OutgoingOffers")
        app.buttons["offers.close"].firstMatch.tap()
        XCTAssertTrue(offers.waitForExistence(timeout: 10))
    }

    func testGiftAlertExit() {
        let app = start("alerts")
        let alert = app.descendants(matching: .any)["alert.n1"].firstMatch
        XCTAssertTrue(alert.waitForExistence(timeout: 25))
        center(alert, in: app).tap()
        XCTAssertTrue(app.staticTexts["Jelly Bunny"].firstMatch.waitForExistence(timeout: 12))
        closeGift(app, returningTo: alert, shotName: "GiftNotification")
    }

    func testGiftMarket() {
        let app = start("shop")
        let market = app.buttons["shop.market"].firstMatch
        XCTAssertTrue(market.waitForExistence(timeout: 25))
        market.tap()
        let first = app.buttons["market.gift.g1"].firstMatch
        XCTAssertTrue(first.waitForExistence(timeout: 12))
        shot("Market")
        center(first, in: app).tap()
        closeGift(app, returningTo: first, shotName: "MarketGift")
        app.buttons["Аукционы"].firstMatch.tap()
        let lot = app.buttons["market.auction.lot1"].firstMatch
        XCTAssertTrue(lot.waitForExistence(timeout: 12))
        lot.tap()
        let bid = app.buttons["auction.bid"].firstMatch
        XCTAssertTrue(bid.waitForExistence(timeout: 12))
        XCTAssertFalse(bid.isEnabled)
        shot("Auction")
    }

    func testGiftShopExit() {
        let app = start("shop")
        let shop = app.buttons["shop.gift.d1"].firstMatch
        XCTAssertTrue(shop.waitForExistence(timeout: 25))
        center(shop, in: app).tap()
        let close = app.buttons["gift.buy.close"].firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 12))
        shot("GiftPurchase")
        close.tap()
        XCTAssertTrue(close.waitForNonExistence(timeout: 10))
        XCTAssertTrue(shop.waitForExistence(timeout: 10))
    }

    func testGiftTradeReview() {
        let app = start("gifts")
        let tile = app.buttons["collection.gift.g1"].firstMatch
        XCTAssertTrue(tile.waitForExistence(timeout: 25))
        center(tile, in: app).tap()
        let close = app.buttons["gift.close"].firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 12))
        let startY = close.frame.midY
        point(app, 0.5, startY / app.frame.height).press(forDuration: 0.15, thenDragTo: point(app, 0.5, 0.08))
        let craft = app.buttons["gift.action.craft"].firstMatch
        XCTAssertTrue(craft.waitForExistence(timeout: 12))
        shot("GiftDetails")
        craft.tap()
        let review = app.buttons["gift.review"].firstMatch
        XCTAssertTrue(review.waitForExistence(timeout: 12))
        XCTAssertTrue(review.isEnabled)
        shot("GiftCraft")
        review.tap()
        let cancel = app.buttons["Отмена"].firstMatch
        XCTAssertTrue(cancel.waitForExistence(timeout: 10))
        shot("GiftWarning")
        cancel.tap()
        app.buttons["gift.operation.close"].firstMatch.tap()
        closeGift(app, returningTo: tile, shotName: "GiftCancel")
    }

    func testGiftCloseFromMessage() {
        let app = start("chat")
        let card = app.buttons["chat.gift.m3"].firstMatch
        XCTAssertTrue(card.waitForExistence(timeout: 25))
        center(card, in: app).tap()
        XCTAssertTrue(app.buttons["gift.slots"].firstMatch.waitForExistence(timeout: 12))
        closeGift(app, returningTo: card, shotName: "ChatGift")
        XCTAssertTrue(app.buttons["chat.send"].firstMatch.waitForExistence(timeout: 10))
    }

    func testGiftCloseFromLink() {
        let app = start("links")
        let card = app.descendants(matching: .any)["link.card.gift"].firstMatch
        XCTAssertTrue(card.waitForExistence(timeout: 25))
        center(card, in: app).tap()
        XCTAssertTrue(app.buttons["gift.action.buy"].firstMatch.waitForExistence(timeout: 12))
        XCTAssertFalse(app.buttons["gift.slots"].firstMatch.exists)
        closeGift(app, returningTo: card, shotName: "LinkGift")
        XCTAssertTrue(app.buttons["chat.send"].firstMatch.waitForExistence(timeout: 10))
    }

    func testGiftCloseFromCollection() {
        let app = start("gifts")
        let tile = app.buttons["collection.gift.g1"].firstMatch
        XCTAssertTrue(tile.waitForExistence(timeout: 25))
        center(tile, in: app).tap()
        closeGift(app, returningTo: tile, shotName: "CollectionGift")
    }

    func testProfileNameAndVisitors() {
        let app = start("profile")
        let source = app.buttons["profile.nameGift"].firstMatch
        XCTAssertTrue(source.waitForExistence(timeout: 25))
        center(source, in: app).tap()
        let slots = app.buttons["gift.slots"].firstMatch
        XCTAssertTrue(slots.waitForExistence(timeout: 15))
        slots.tap()
        XCTAssertTrue(app.buttons["У имени"].firstMatch.waitForExistence(timeout: 10))
        shot("GiftSlots")
        app.terminate()
        let view = start("profile")
        profileAction("profile.visitors", in: view)
        XCTAssertTrue(view.navigationBars["Посетители"].firstMatch.waitForExistence(timeout: 10))
        shot("Visitors")
    }

    func testProfileFromChat() {
        let app = start("chat")
        let info = app.buttons["chat.info"].firstMatch
        XCTAssertTrue(info.waitForExistence(timeout: 25))
        info.tap()
        let profile = app.buttons["info.peer.profile"].firstMatch
        XCTAssertTrue(profile.waitForExistence(timeout: 15))
        profile.tap()
        let page = app.navigationBars["Лена"].firstMatch
        XCTAssertTrue(page.waitForExistence(timeout: 15))
        XCTAssertTrue(app.buttons["QR-код профиля"].firstMatch.waitForExistence(timeout: 8))
        shot("PeerFromChat")
        page.buttons.element(boundBy: 0).tap()
        XCTAssertTrue(profile.waitForExistence(timeout: 12))
        app.navigationBars["О чате"].buttons.element(boundBy: 0).tap()
        XCTAssertTrue(info.waitForExistence(timeout: 12))
        XCTAssertTrue(app.buttons["chat.send"].firstMatch.waitForExistence(timeout: 8))
        shot("PeerBack")
    }

    func testChannelSignature() {
        let app = start("channel")
        let picker = app.buttons["channel.signature"].firstMatch
        XCTAssertTrue(picker.waitForExistence(timeout: 25))
        XCTAssertFalse(app.buttons["channel.personal"].firstMatch.exists)
        picker.tap()
        let personal = app.buttons["От своего имени"].firstMatch
        XCTAssertTrue(personal.waitForExistence(timeout: 10))
        shot("SenderIdentity")
        personal.tap()
        let reset = app.buttons["channel.personal"].firstMatch
        XCTAssertTrue(reset.waitForExistence(timeout: 10))
        shot("PersonalPost")
        reset.tap()
        XCTAssertTrue(reset.waitForNonExistence(timeout: 10))
        XCTAssertTrue(picker.exists)
    }

    func testChannelSubscriber() {
        let reader = start("reader")
        XCTAssertTrue(reader.buttons["channel.mute"].firstMatch.waitForExistence(timeout: 25))
        XCTAssertFalse(reader.buttons["chat.send"].firstMatch.exists)
        XCTAssertFalse(reader.buttons["channel.signature"].firstMatch.exists)
        XCTAssertFalse(reader.textFields["chat.composer"].firstMatch.exists)
        shot("Subscriber")
    }

    func testChannelLinkPreview() {
        let app = start("links")
        let card = app.descendants(matching: .any)["link.card.channel"].firstMatch
        XCTAssertTrue(card.waitForExistence(timeout: 25))
        shot("Cards")
        center(card, in: app).tap()
        XCTAssertTrue(app.buttons["Подписаться"].firstMatch.waitForExistence(timeout: 12))
        XCTAssertTrue(app.staticTexts["Публичная запись"].firstMatch.waitForExistence(timeout: 8))
        XCTAssertFalse(app.buttons["chat.send"].firstMatch.exists)
        shot("ChannelPreview")
    }

    func testCommunityLinkOpensPostFeed() {
        let app = start("links")
        let card = app.descendants(matching: .any)["link.card.community"].firstMatch
        XCTAssertTrue(card.waitForExistence(timeout: 25))
        center(card, in: app).tap()
        XCTAssertTrue(app.navigationBars["Сообщество"].firstMatch.waitForExistence(timeout: 12))
        XCTAssertTrue(app.staticTexts["Дизайн GRAM"].firstMatch.waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["Выйти"].firstMatch.exists)
        XCTAssertFalse(app.buttons["channel.mute"].firstMatch.exists)
        shot("Community")
        let gifts = app.buttons["community.gifts"].firstMatch
        XCTAssertTrue(gifts.waitForExistence(timeout: 10))
        gifts.tap()
        XCTAssertTrue(app.navigationBars["Подарки"].firstMatch.waitForExistence(timeout: 12))
        XCTAssertTrue(app.buttons["community.gift.g1"].firstMatch.waitForExistence(timeout: 10))
        shot("CommunityGifts")
        let tile = app.buttons["community.gift.g1"].firstMatch
        center(tile, in: app).tap()
        closeGift(app, returningTo: tile, shotName: "CommunityGift")
    }

    func testCommunityCreationAndSettings() {
        let app = start("directory")
        let create = app.buttons["community.new"].firstMatch
        XCTAssertTrue(create.waitForExistence(timeout: 25))
        create.tap()
        let field = app.textFields["community.title"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 12))
        let save = app.buttons["community.save"].firstMatch
        XCTAssertTrue(save.waitForExistence(timeout: 6))
        XCTAssertFalse(save.isEnabled)
        field.tap()
        let intro = app.buttons["Continue"].firstMatch
        if intro.waitForExistence(timeout: 2), intro.isHittable { intro.tap() }
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 12))
        field.typeText("GRAM Club")
        let address = app.textFields["community.address"].firstMatch
        XCTAssertTrue(address.waitForExistence(timeout: 8))
        address.tap()
        address.typeText("gram_club")
        XCTAssertTrue(app.staticTexts["Адрес свободен"].firstMatch.waitForExistence(timeout: 10))
        shot("CommunityAddress")
        save.tap()
        let edit = app.buttons["community.edit"].firstMatch
        XCTAssertTrue(edit.waitForExistence(timeout: 15))
        XCTAssertTrue(app.buttons["Написать пост"].firstMatch.exists)
        XCTAssertFalse(app.buttons["chat.send"].firstMatch.exists)
        shot("CommunityOwner")
        edit.tap()
        XCTAssertTrue(app.navigationBars["Настройки сообщества"].firstMatch.waitForExistence(timeout: 10))
        shot("CommunitySettings")
    }

    func testInputAndReply() {
        let app = start("keyboard")
        let send = app.buttons["chat.send"].firstMatch
        XCTAssertTrue(send.waitForExistence(timeout: 25))
        let keyboard = app.keyboards.firstMatch
        XCTAssertTrue(keyboard.waitForExistence(timeout: 15))
        let intro = app.buttons["Continue"].firstMatch
        if intro.exists && intro.isHittable { intro.tap() }
        XCTAssertTrue(keyboard.keys.firstMatch.waitForExistence(timeout: 10))
        shot("Keyboard")
        // The iOS keyboard element contains the keys only. Its system suggestion
        // strip is a separate sibling above them, even when it offers no words.
        let suggestions = app.otherElements["Typing Predictions"].firstMatch
        var top = keyboard.frame.minY
        if suggestions.exists {
            let frame = suggestions.frame
            XCTAssertEqual(frame.maxY, top, accuracy: 1)
            top = frame.minY
        }
        let gap = top - send.frame.maxY
        print("Keyboard gap \(gap) points")
        XCTAssertGreaterThanOrEqual(gap, -2)
        XCTAssertLessThan(gap, 18)
        XCTAssertFalse(app.buttons["Скрыть клавиатуру"].exists)
        XCTAssertTrue(app.frame.contains(send.frame))
        let message = app.staticTexts["Скоро?"].firstMatch
        XCTAssertTrue(message.waitForExistence(timeout: 10))
        XCTAssertLessThan(message.frame.maxY, send.frame.minY)
        let from = center(message, in: app)
        from.press(forDuration: 0.05, thenDragTo: from.withOffset(CGVector(dx: -140, dy: 1)))
        let preview = app.staticTexts["chat.reply.preview"].firstMatch
        XCTAssertTrue(preview.waitForExistence(timeout: 8))
        XCTAssertEqual(preview.label, "Скоро?")
        XCTAssertLessThanOrEqual(preview.frame.maxY, send.frame.minY)
        XCTAssertEqual(send.frame.maxY, top - gap, accuracy: 1)
        XCTAssertEqual(app.textFields["chat.composer"].firstMatch.value as? String, "Договорились!")
        shot("Reply")
    }

    func testOldPhotoLocation() {
        let app = start("history")
        let info = app.buttons["chat.info"].firstMatch
        XCTAssertTrue(info.waitForExistence(timeout: 25))
        info.tap()
        let tile = app.buttons["info.media.old-photo"].firstMatch
        XCTAssertTrue(tile.waitForExistence(timeout: 25))
        shot("Shelf")
        // A List may report the whole three-column row as the accessible
        // frame for its only button. This fixture places the photo first.
        let box = tile.frame
        let photoCenter = CGPoint(x: box.minX + min(box.width, box.height) * 0.5, y: box.midY)
        XCTAssertTrue(app.frame.contains(photoCenter))
        point(app, 0, 0).withOffset(CGVector(dx: photoCenter.x, dy: photoCenter.y)).tap()
        let menu = app.buttons["Действия с фото"].firstMatch
        XCTAssertTrue(menu.waitForExistence(timeout: 12))
        center(menu, in: app).tap()
        let jump = app.buttons["Перейти к сообщению"].firstMatch
        XCTAssertTrue(jump.waitForExistence(timeout: 8))
        jump.tap()
        let photo = app.buttons["chat.media.old-photo"].firstMatch
        XCTAssertTrue(photo.waitForExistence(timeout: 15))
        XCTAssertTrue(app.staticTexts["Помню!"].firstMatch.waitForExistence(timeout: 6))
        XCTAssertTrue(app.frame.contains(photo.frame))
        XCTAssertLessThan(photo.frame.maxY, app.buttons["chat.send"].firstMatch.frame.minY)
        shot("Located")
    }

    func testViewerGestures() {
        let app = start("photos")
        let thumb = app.buttons["chat.media.f2"].firstMatch
        XCTAssertTrue(thumb.waitForExistence(timeout: 25))
        let caption = app.descendants(matching: .any)["chat.caption.f2"].firstMatch
        XCTAssertTrue(caption.waitForExistence(timeout: 8))
        shot("Photos")
        print("Photo frame \(thumb.frame), caption \(caption.frame)")
        XCTAssertEqual(thumb.frame.width, thumb.frame.height * 2, accuracy: 2)
        XCTAssertLessThanOrEqual(caption.frame.maxX, thumb.frame.maxX + 1)
        XCTAssertGreaterThanOrEqual(caption.frame.minX, thumb.frame.minX - 1)
        center(thumb, in: app).tap()
        let counter = app.staticTexts["2 из 3"].firstMatch
        XCTAssertTrue(counter.waitForExistence(timeout: 10))
        let image = app.images.matching(identifier: "viewer.image").firstMatch
        XCTAssertTrue(image.waitForExistence(timeout: 15))
        shot("Viewer")
        let mid = point(app, 0.5, 0.5)
        mid.doubleTap()
        let enlarged = app.images.matching(NSPredicate(format: "identifier == %@ AND value != %@", "viewer.image", "100%")).firstMatch
        XCTAssertTrue(enlarged.waitForExistence(timeout: 6))
        shot("Zoom")
        mid.doubleTap()
        XCTAssertTrue(enlarged.waitForNonExistence(timeout: 6))
        mid.tap()
        XCTAssertTrue(counter.waitForNonExistence(timeout: 5))
        mid.tap()
        XCTAssertTrue(counter.waitForExistence(timeout: 5))
        point(app, 0.86, 0.5).press(forDuration: 0.05, thenDragTo: point(app, 0.15, 0.5))
        XCTAssertTrue(app.staticTexts["3 из 3"].firstMatch.waitForExistence(timeout: 6))
        shot("Next")
        mid.press(forDuration: 0.05, thenDragTo: point(app, 0.5, 0.87))
        XCTAssertTrue(thumb.waitForExistence(timeout: 8))
        XCTAssertTrue(counter.waitForNonExistence(timeout: 6))
        XCTAssertTrue(app.frame.contains(thumb.frame))
        shot("Back")
    }
}
#endif
