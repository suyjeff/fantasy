import XCTest

/// The Trades tab against what the engine said for the test leagues (ios/Fixtures): the same ideas in the same order, and the
/// tray that prices one.
final class TradesTests: XCTestCase {
    @MainActor func testIdeas() throws {
        continueAfterFailure = true
        let app = try trades("wk13")
        let slice = try Fixture.read("wk13", "tradeIdeas")
        let first = slice.cards.items[0].versions.items[0]
        XCTAssertTrue(app.buttons["open trade/\(first.key.string)"].firstMatch.waitForExistence(timeout: 120), "\(first.key.string) isn't found")
        // The search shows the best so far, and the rest as they come.
        let done = NSPredicate(format: "label CONTAINS 'Searching'")
        XCTAssertTrue(app.staticTexts.matching(done).firstMatch.waitForNonExistence(timeout: 120), "It never finishes")
        shows(app, slice.cards.items.prefix(3).map { group in
            let card = group.versions.items[0]
            return ["Send \(card.give.items[0].player.name.string)", card.partner.name.string, card.gain.figure?.replacingOccurrences(of: "+", with: "plus "), card.odds.label.string]
        }, "ideas")
        keep(app.screenshot(), as: "trades-ideas-light")
        try auditScreen(app, .all, "trades-ideas-light")
        let route = "trade/\(first.key.string)"
        app.buttons["open \(route)"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["shows \(route)"].waitForExistence(timeout: 20), "\(route) didn't open")
        Thread.sleep(forTimeInterval: 2)
        keep(app.screenshot(), as: "trades-trade-light")
        try auditTray(app, route, "trades-trade-light")
    }

    @MainActor func testTargets() throws {
        continueAfterFailure = true
        let app = try trades("wk13", "-appearance", "dark")
        app.segmentedControls.buttons["Targets"].tap()
        let slice = try Fixture.read("wk13", "targets")
        let first = slice.rows.items[0]
        XCTAssertTrue(app.buttons["open player/\(first.player.id.string)"].firstMatch.waitForExistence(timeout: 20), "\(first.player.name.string) isn't there")
        shows(app, slice.rows.items.map { [$0.player.name.string, $0.team.name.string, $0.add.figure, $0.ownerCost.figure] }, "targets")
        keep(app.screenshot(), as: "trades-targets-dark")
        pick("Team needs", from: "Show", app)
        shows(app, slice.needs.items.map { [$0.team.name.string] + $0.holes.items.filter { $0.big.isTrue }.map { "\($0.pos.string) \($0.pts.text.string)" } }, "needs")
        keep(app.screenshot(), as: "trades-needs-dark")
        try auditScreen(app, XCUIAccessibilityAuditType.all.subtracting(.dynamicType), "trades-needs-dark")
    }

    @MainActor func testClosed() throws {
        continueAfterFailure = true
        let app = try trades("playoffs15")
        let look = app.buttons["Look Anyway"].firstMatch
        XCTAssertTrue(look.waitForExistence(timeout: 20), "Nothing says that trades are closed")
        keep(app.screenshot(), as: "trades-closed-light")
        look.tap()
        let first = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'open trade/'")).firstMatch
        XCTAssertTrue(first.waitForExistence(timeout: 120), "There is nothing to look at")
    }

    @MainActor
    private func trades(_ league: String, _ arguments: String...) throws -> XCUIApplication {
        let app = try open(league, arguments)
        app.tabBars.buttons["Trades"].firstMatch.tap()
        XCTAssertTrue(app.segmentedControls.firstMatch.waitForExistence(timeout: 20), "Trades didn't open")
        return app
    }
}
