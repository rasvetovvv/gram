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

    func testInputAndReply() {
        let app = start("keyboard")
        let send = app.buttons["chat.send"].firstMatch
        XCTAssertTrue(send.waitForExistence(timeout: 25))
        let keyboard = app.keyboards.firstMatch
        XCTAssertTrue(keyboard.waitForExistence(timeout: 15))
        let intro = app.buttons["Continue"].firstMatch
        if intro.waitForExistence(timeout: 2), intro.isHittable { intro.tap() }
        XCTAssertTrue(keyboard.keys.firstMatch.waitForExistence(timeout: 10))
        shot("Keyboard")
        let gap = keyboard.frame.minY - send.frame.maxY
        print("Keyboard gap \(gap) points")
        XCTAssertGreaterThanOrEqual(gap, -2)
        XCTAssertLessThan(gap, 18)
        XCTAssertFalse(app.buttons["Скрыть клавиатуру"].exists)
        XCTAssertTrue(send.isHittable)
        let message = app.staticTexts["Скоро?"].firstMatch
        XCTAssertTrue(message.waitForExistence(timeout: 10))
        XCTAssertTrue(message.isHittable)
        let from = message.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        from.press(forDuration: 0.05, thenDragTo: from.withOffset(CGVector(dx: -140, dy: 1)))
        XCTAssertTrue(app.staticTexts["chat.reply.preview"].firstMatch.waitForExistence(timeout: 6))
        shot("Reply")
    }

    func testViewerGestures() {
        let app = start("photos")
        let thumb = app.buttons["chat.media.f2"].firstMatch
        XCTAssertTrue(thumb.waitForExistence(timeout: 25))
        XCTAssertTrue(thumb.isHittable)
        let caption = app.descendants(matching: .any)["chat.caption.f2"].firstMatch
        XCTAssertTrue(caption.waitForExistence(timeout: 8))
        shot("Photos")
        print("Photo frame \(thumb.frame), caption \(caption.frame)")
        XCTAssertEqual(thumb.frame.width, thumb.frame.height * 2, accuracy: 2)
        XCTAssertLessThanOrEqual(caption.frame.maxX, thumb.frame.maxX + 1)
        XCTAssertGreaterThanOrEqual(caption.frame.minX, thumb.frame.minX - 1)
        thumb.tap()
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
        XCTAssertTrue(thumb.isHittable)
    }
}
#endif
