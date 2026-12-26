import XCTest

/// The rankings and what the search field finds, against what the engine said for the test leagues (ios/Fixtures).
final class SearchTests: XCTestCase {
    @MainActor func testRankings() throws {
        continueAfterFailure = true
        let app = try search("superflex9")
        let rows = try Fixture.read("superflex9", "players").rows.items
        try XCTUnwrap(rows.first).appears(app)
        keep(app.screenshot(), as: "search-light")
        let seen = Seen.all(try app.snapshot())
        for row in rows.prefix(6) {
            let shown = try XCTUnwrap(seen.first { $0.id == "open player/\(row.player.id.string)" }, "\(row.player.name.string) isn't there")
            for words in [row.player.name.string, row.standing.string, row.perWeek.figure, row.value.figure].compactMap({ $0 }) {
                XCTAssertTrue(shown.label.contains(said(words)), "\(words) isn't in \(shown.label)")
            }
        }
        try auditScreen(app, .all, "search-light")

        app.buttons["Position"].tap()
        app.buttons["QB"].firstMatch.tap()
        app.buttons["Whose"].tap()
        app.buttons["Your team"].firstMatch.tap()
        Thread.sleep(forTimeInterval: 2)
        keep(app.screenshot(), as: "search-mine-light")
        let mine = Seen.all(try app.snapshot()).filter { $0.id.hasPrefix("open player/") }
        XCTAssertFalse(mine.isEmpty, "You have no quarterback")
        for row in mine { XCTAssertTrue(row.label.lowercased().contains("quarterback") && row.label.lowercased().contains("your team"), row.label) }
    }

    @MainActor func testFound() throws {
        continueAfterFailure = true
        let app = try search("wk13", "-appearance", "dark")
        try XCTUnwrap(try Fixture.read("wk13", "players").rows.items.first).appears(app)
        keep(app.screenshot(), as: "search-dark")
        let field = app.searchFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 10), "There is no field")
        let him = try XCTUnwrap(try Fixture.all("wk13", "search").first { !$0.players.items.isEmpty })
        field.tap()
        field.typeText(him.query.string)
        for hit in him.players.items {
            let row = app.buttons["open player/\(hit.player.id.string)"].firstMatch
            XCTAssertTrue(row.waitForExistence(timeout: 10), "\(hit.player.name.string) isn't found")
        }
        Thread.sleep(forTimeInterval: 1)
        keep(app.screenshot(), as: "search-found-dark")
        try auditScreen(app, XCUIAccessibilityAuditType.all.subtracting(.dynamicType), "search-found-dark")

        type("zzzz", over: field)
        XCTAssertTrue(app.staticTexts["Nothing Matches “zzzz”"].waitForExistence(timeout: 10), "Nothing says that nothing was found")
        keep(app.screenshot(), as: "search-nothing-dark")

        type("odds", over: field)
        let place = app.buttons["open playoffs"].firstMatch
        XCTAssertTrue(place.waitForExistence(timeout: 10), "The playoff odds have no place")
        keep(app.screenshot(), as: "search-screens-dark")
        place.tap()
        XCTAssertTrue(app.navigationBars["League"].waitForExistence(timeout: 10), "It didn't go there")
    }

    @MainActor func testLargest() throws {
        continueAfterFailure = true
        let app = try search("wk13", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
        Thread.sleep(forTimeInterval: 2)
        keep(app.screenshot(), as: "search-largest")
        try auditScreen(app, XCUIAccessibilityAuditType.all.subtracting([.dynamicType, .elementDetection]), "search-largest")
    }

    @MainActor
    private func search(_ league: String, _ arguments: String...) throws -> XCUIApplication {
        let app = try open(league, arguments)
        app.tabBars.buttons["Search"].firstMatch.tap()
        XCTAssertTrue(app.navigationBars["Players"].waitForExistence(timeout: 10), "Search didn't open")
        return app
    }

    @MainActor
    private func type(_ words: String, over field: XCUIElement) {
        field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: (field.value as? String ?? "").count) + words)
    }
}

extension Fixture {
    /// The first of the rankings, once the engine has answered.
    @MainActor
    fileprivate func appears(_ app: XCUIApplication) {
        XCTAssertTrue(app.buttons["open player/\(self.player.id.string)"].firstMatch.waitForExistence(timeout: 20), "\(self.player.name.string) isn't first")
    }
}
