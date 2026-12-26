import XCTest

/// The Team tab against what the engine said for the test leagues (ios/Fixtures): the lineup, the moves and the roster, and
/// the trays that weigh a start and price a claim.
final class TeamTests: XCTestCase {
    /// A league with a change to make and an empty slot, and no FAAB.
    @MainActor func testLineup() throws {
        continueAfterFailure = true
        let app = try team("superflex9")
        let slice = try Fixture.read("superflex9", "lineup")
        shows(app, slice.rows.items.compactMap { $0.player.exists ? [$0.player.name.string, $0.score.value.figure] : nil }, "lineup")
        keep(app.screenshot(), as: "team-lineup-light")
        try auditScreen(app, .all, "team-lineup-light")
        let swap = try XCTUnwrap(slice.rows.items.first { $0.swap.exists })
        let change = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "\(swap.swap.player.name.string) adds")).firstMatch
        for _ in 0..<4 where !change.isHittable { app.swipeUp() }
        keep(app.screenshot(), as: "team-lineup-2-light")
        change.tap()
        let ids = ([swap.player] + swap.against.items).map(\.id.string).filter { !$0.isEmpty }
        let route = "startsit/" + ids.joined(separator: "/")
        XCTAssertTrue(app.staticTexts["shows \(route)"].waitForExistence(timeout: 20), "\(route) didn't open")
        Thread.sleep(forTimeInterval: 1)
        keep(app.screenshot(), as: "team-startsit-light")
        try auditTray(app, route, "team-startsit-light")
    }

    /// A league with bids to make.
    @MainActor func testWaivers() throws {
        continueAfterFailure = true
        let app = try team("preseason", page: "Waivers")
        let moves = try Fixture.read("preseason", "waivers").moves.items
        shows(app, moves.map { [$0.player.name.string, $0.gain.figure, $0.bid.bid.figure, $0.text.string] }, "moves")
        keep(app.screenshot(), as: "team-waivers-light")
        try auditScreen(app, .all, "team-waivers-light")
        let route = "waiver/\(moves[0].player.id.string)"
        app.buttons["open \(route)"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["shows \(route)"].waitForExistence(timeout: 20), "\(route) didn't open")
        Thread.sleep(forTimeInterval: 1)
        keep(app.screenshot(), as: "team-waiver-light")
        XCTAssertTrue(
            Seen.all(try app.snapshot()).contains { $0.label.contains("Bid") && $0.label.contains(moves[0].bid.bid.text.string) }, "The bid isn't \(moves[0].bid.bid.text.string)")
        try auditTray(app, route, "team-waiver-light")
    }

    @MainActor func testFreeAgents() throws {
        continueAfterFailure = true
        let app = try team("wk13", page: "Waivers", "-appearance", "dark")
        keep(app.screenshot(), as: "team-waivers-dark")
        pick("Free agents", from: "Show", app)
        pick("QB", from: "Position", app)
        pick("This week", from: "Sort", app)
        let free = try Fixture.all("wk13", "freeAgents")[1].rows.items
        XCTAssertTrue(app.buttons["open waiver/\(free[0].player.id.string)"].firstMatch.waitForExistence(timeout: 10), "\(free[0].player.name.string) isn't there")
        shows(app, free.map { [$0.player.name.string, $0.week.figure] }, "free agents")
        keep(app.screenshot(), as: "team-free-dark")
        pick("Streamers", from: "Show", app)
        let streamers = try Fixture.read("wk13", "streamers").rows.items
        pick("DEF", from: "Position", app)
        XCTAssertTrue(app.buttons["open waiver/\(streamers[0].player.id.string)"].firstMatch.waitForExistence(timeout: 10), "\(streamers[0].player.name.string) isn't there")
        shows(app, streamers.map { [$0.player.name.string, $0.proj.figure] }, "streamers")
        keep(app.screenshot(), as: "team-streamers-dark")
        try auditScreen(app, XCUIAccessibilityAuditType.all.subtracting(.dynamicType), "team-streamers-dark")
    }

    /// A game to win or go home, then everyone you have.
    @MainActor func testRoster() throws {
        continueAfterFailure = true
        let app = try team("playoffs15", "-appearance", "dark")
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'Win or Go Home'")).firstMatch.exists, "Nothing says that it's one game")
        keep(app.screenshot(), as: "team-lineup-dark")
        app.segmentedControls.buttons["Roster"].tap()
        let rows = try Fixture.read("playoffs15", "roster").rows.items
        XCTAssertTrue(app.buttons["open player/\(rows[0].player.id.string)"].firstMatch.waitForExistence(timeout: 10), "\(rows[0].player.name.string) isn't there")
        shows(app, rows.prefix(4).map { [$0.player.name.string, $0.perWeek.figure, $0.posRank.string] }, "roster")
        keep(app.screenshot(), as: "team-roster-dark")
        app.swipeUp()
        Thread.sleep(forTimeInterval: 1)
        keep(app.screenshot(), as: "team-roster-2-dark")
        try auditScreen(app, XCUIAccessibilityAuditType.all.subtracting(.dynamicType), "team-roster-2-dark")
    }

    @MainActor func testLargest() throws {
        continueAfterFailure = true
        let app = try team("superflex9", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
        for page in ["Lineup", "Waivers", "Roster"] {
            app.segmentedControls.buttons[page].tap()
            Thread.sleep(forTimeInterval: 2)
            keep(app.screenshot(), as: "team-\(page.lowercased())-largest")
            try auditScreen(app, XCUIAccessibilityAuditType.all.subtracting([.dynamicType, .elementDetection]), "team-\(page)-largest")
        }
    }

    // ---------- Around it ----------

    @MainActor
    private func team(_ league: String, page: String? = nil, _ arguments: String...) throws -> XCUIApplication {
        let app = try open(league, arguments)
        app.tabBars.buttons["Team"].firstMatch.tap()
        let first = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'open '")).firstMatch
        XCTAssertTrue(first.waitForExistence(timeout: 20), "Team didn't open")
        if let page {
            app.segmentedControls.buttons[page].tap()
            Thread.sleep(forTimeInterval: 2)
        }
        return app
    }

    @MainActor
    private func pick(_ option: String, from menu: String, _ app: XCUIApplication) {
        app.buttons[menu].firstMatch.tap()
        app.buttons[option].firstMatch.tap()
        Thread.sleep(forTimeInterval: 1)
    }

    /// Whichever rows are on screen say all that the fixture says of them, and the first is.
    @MainActor
    private func shows(_ app: XCUIApplication, _ rows: [[String?]], _ what: String) {
        guard let seen = try? Seen.all(app.snapshot()).filter({ $0.id.hasPrefix("open ") }) else { return XCTFail("\(what): there is no snapshot") }
        for (index, row) in rows.enumerated() {
            let words = row.compactMap { $0 }.filter { !$0.isEmpty }.map(said)
            let named = seen.filter { $0.label.hasPrefix(words[0]) }
            if named.isEmpty { XCTAssertGreaterThan(index, 0, "\(what): \(words[0]) isn't there") }
            else { XCTAssertTrue(named.contains { element in words.allSatisfy { element.label.contains($0) } }, "\(what): \(named.map(\.label)) doesn't say \(words)") }
        }
    }
}
