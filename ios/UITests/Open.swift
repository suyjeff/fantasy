import XCTest

extension XCTestCase {
    /// Opens a test league and waits until it is as the fixtures have it: read, built, played out and read again.
    @MainActor
    func open(_ league: String, _ arguments: String...) throws -> XCUIApplication { try open(league, arguments) }
    @MainActor
    func open(_ league: String, _ arguments: [String]) throws -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-fixture", league] + (arguments.contains("-appearance") ? [] : ["-appearance", "light"]) + (arguments.contains("-theme") ? [] : ["-theme", "Iris"]) + arguments
        app.launch()
        let late = Date(timeIntervalSinceNow: 120)
        var ready = false
        while !ready, Date() < late {
            Thread.sleep(forTimeInterval: 1)
            ready = ((try? look(app)) ?? []).contains { $0.id == "freshness" && ($0.label.hasPrefix("Updated") || $0.label.hasPrefix("Scores")) }
        }
        XCTAssertTrue(ready, "\(league) didn't open")
        return app
    }

    /// All that is on the screen. A Mac with too much to do can take longer over one look than XCTest waits, and the next may do.
    @MainActor
    func look(_ app: XCUIApplication) throws -> [Seen] {
        for _ in 0..<3 { if let seen = try? app.snapshot() { return Seen.all(seen) } }
        return Seen.all(try app.snapshot())
    }

    /// A tab, and one of its parts by its name.
    @MainActor
    func go(_ app: XCUIApplication, to tab: String, _ part: String? = nil) {
        let button = app.tabBars.buttons[tab].firstMatch
        // The bar shrinks on the way down a page, and its other tabs with it.
        for _ in 0..<3 where !button.exists { app.swipeDown() }
        // Now and then the system leaves it small at the top of a page. A tap on what is left of it opens it, for a person too.
        if !button.exists {
            print("The tab bar stayed small")
            app.tabBars.buttons.firstMatch.tap()
            _ = button.waitForExistence(timeout: 5)
        }
        button.tap()
        // At the largest type they are in a menu.
        if app.launchArguments.contains(where: { $0.contains("Accessibility") }) {
            XCTAssertTrue(app.buttons["segments"].firstMatch.waitForExistence(timeout: 20), "\(tab) didn't open")
            if let part, app.buttons["segments"].firstMatch.value as? String != part { pick(part, from: "segments", app) }
            return
        }
        let control = segment(part ?? ["Team": "Lineup", "Trades": "Ideas"][tab] ?? "Power Rank", of: tab, app)
        XCTAssertTrue(control.waitForExistence(timeout: 20), "\(tab) didn't open")
        if part != nil { control.tap() }
    }
    @MainActor
    func leagueButton(_ app: XCUIApplication) -> XCUIElement { app.buttons.matching(NSPredicate(format: "label == 'League and settings'")).firstMatch }
    /// Settings, from the button beside Week's title. The tab bar has a League too.
    @MainActor
    func settings(_ app: XCUIApplication) {
        let gear = leagueButton(app)
        XCTAssertTrue(gear.waitForExistence(timeout: 10), "There is no way to Settings")
        gear.tap()
        XCTAssertTrue(app.descendants(matching: .any)["shows settings"].firstMatch.waitForExistence(timeout: 10), "Settings didn't open")
    }
    /// The button for a part, in the control that is named after its tab.
    @MainActor
    func segment(_ part: String, of tab: String, _ app: XCUIApplication) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", tab)).buttons[part].firstMatch
    }

    /// The one in the tray, where the page under it has one of the same name: the tray's come after.
    @MainActor
    func inTray(_ app: XCUIApplication, _ id: String) -> XCUIElement {
        let all = app.buttons.matching(identifier: id), count = all.count
        // He can be further down the same tray too, where a tap doesn't reach.
        for index in (0..<count).reversed() where all.element(boundBy: index).isHittable { return all.element(boundBy: index) }
        return all.element(boundBy: max(0, count - 1))
    }

    /// Your week 13 game in Playoff Scenarios, once it says what a win makes your odds.
    @MainActor
    func weighed(_ app: XCUIApplication) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "identifier == 'pick 13:4:8 4' AND label CONTAINS 'puts you at'")).firstMatch
    }

    /// Scrolls until it can be tapped. A list's rows aren't there at all until they are near.
    @MainActor
    func reach(_ element: XCUIElement, _ app: XCUIApplication) {
        for _ in 0..<10 where !element.isHittable { app.swipeUp(velocity: .slow) }
    }

    /// Pictures of a page from its top to its end, each a part further down than the last.
    @MainActor
    func whole(_ app: XCUIApplication, _ name: String) {
        var last = Data()
        for part in 1...12 {
            let picture = app.screenshot()
            // The end doesn't move.
            if picture.pngRepresentation == last { break }
            last = picture.pngRepresentation
            keep(picture, as: "\(name)-part\(part)")
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.78))
                .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.3)), withVelocity: .slow, thenHoldForDuration: 0.3)
            Thread.sleep(forTimeInterval: 1)
        }
    }

    /// Picks from one of a page's menus.
    @MainActor
    func pick(_ option: String, from menu: String, _ app: XCUIApplication) {
        // One with a line under it says that too.
        let choice = app.buttons.matching(NSPredicate(format: "label == %@ OR label BEGINSWITH %@", option, "\(option),")).firstMatch
        for _ in 0..<3 where !choice.exists {
            app.buttons[menu].firstMatch.tap()
            // The page can be drawn again under an open menu, which shuts it.
            if choice.waitForExistence(timeout: 3) { break }
        }
        choice.tap()
        Thread.sleep(forTimeInterval: 1)
    }

    /// Whichever rows are on screen say all that the fixture says of them, and the first is.
    @MainActor
    func shows(_ app: XCUIApplication, _ rows: [[String?]], _ what: String) {
        guard let seen = try? look(app).filter({ $0.id.hasPrefix("open ") }) else { return XCTFail("\(what): there is no snapshot") }
        for (index, row) in rows.enumerated() {
            let words = row.compactMap { $0 }.filter { !$0.isEmpty }.map(said)
            let named = seen.filter { $0.label.hasPrefix(words[0]) }
            if named.isEmpty { XCTAssertGreaterThan(index, 0, "\(what): \(words[0]) isn't there") }
            else { XCTAssertTrue(named.contains { element in words.allSatisfy { element.label.contains($0) } }, "\(what): \(named.map(\.label)) doesn't say \(words)") }
        }
    }
}
