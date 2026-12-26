import XCTest

/// The League tab against what the engine said for the test leagues (ios/Fixtures): every team's place and figure.
final class LeagueTests: XCTestCase {
    @MainActor func testPower() throws {
        continueAfterFailure = true
        let app = try league("wk13")
        let rows = try Fixture.read("wk13", "power").rows.items
        shows(app, rows.map { [Self.place($0.rank.string), $0.team.name.string, $0.record.string, $0.score.figure] }, "power")
        keep(app.screenshot(), as: "league-power-light")
        try auditScreen(app, .all, "league-power-light")
        pick("Forecast", from: "Ranked by", app)
        keep(app.screenshot(), as: "league-forecast-light")
        app.buttons["open team/\(rows[0].team.id.string)"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["shows team/\(rows[0].team.id.string)"].waitForExistence(timeout: 20), "The team didn't open")
    }

    @MainActor func testStandings() throws {
        continueAfterFailure = true
        let app = try league("wk13", page: "Standings", "-appearance", "dark")
        let rows = try Fixture.read("wk13", "standings").rows.items
        shows(app, rows.map { [Self.place($0.seed.string), $0.team.name.string, $0.record.string, $0.playoffs.figure] }, "standings")
        keep(app.screenshot(), as: "league-standings-dark")
        pick("Points for", from: "Show", app)
        shows(app, rows.map { [Self.place($0.seed.string), $0.team.name.string, $0.pf.figure] }, "points for")
        try auditScreen(app, XCUIAccessibilityAuditType.all.subtracting(.dynamicType), "league-standings-dark")
    }

    @MainActor func testPlayoffs() throws {
        continueAfterFailure = true
        for (name, appearance) in [("wk13", "light"), ("playoffs15", "dark")] {
            let app = try league(name, page: "Playoffs", "-appearance", appearance)
            let race = try Fixture.read(name, "race")
            shows(app, race.rows.items.map { [$0.team.name.string, $0.record.string, race.set.isTrue ? $0.title.figure : $0.playoffs.figure] }, "the race")
            keep(app.screenshot(), as: "league-playoffs-\(name)-\(appearance)")
            try auditScreen(app, XCUIAccessibilityAuditType.all.subtracting(.dynamicType), "league-playoffs-\(name)-\(appearance)")
        }
    }

    /// A result picked moves everyone's odds, to what the engine says of the same picks.
    @MainActor func testWhatIf() throws {
        continueAfterFailure = true
        let app = try league("wk13", page: "Playoffs")
        app.buttons["What If…"].firstMatch.tap()
        let side = app.buttons["pick 13:4:8 4"].firstMatch
        XCTAssertTrue(side.waitForExistence(timeout: 60), "There is no game to pick")
        keep(app.screenshot(), as: "league-whatif-light")
        side.tap()
        let picked = try XCTUnwrap(try Fixture.all("wk13", "whatIf").first { $0.picks.items.count == 1 })
        let odds = try XCTUnwrap(picked.after.items.first { $0.team.mine.isTrue }).playoffs.figure
        let bar = app.staticTexts["what if"].firstMatch
        let settled = NSPredicate(format: "label CONTAINS %@ AND label CONTAINS '1 result picked'", said(odds ?? ""))
        XCTAssertEqual(XCTWaiter().wait(for: [XCTNSPredicateExpectation(predicate: settled, object: bar)], timeout: 30), .completed, "\(bar.label) isn't \(odds ?? "")")
        keep(app.screenshot(), as: "league-whatif-picked-light")
        try auditScreen(app, XCUIAccessibilityAuditType.all.subtracting(.dynamicType), "league-whatif-light")
    }

    @MainActor func testPathsAndBracket() throws {
        continueAfterFailure = true
        let app = try league("wk13", "-appearance", "dark")
        app.buttons["open team/4"].firstMatch.tap()
        app.buttons["open paths/4"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["shows paths/4"].waitForExistence(timeout: 60), "The ways in didn't open")
        Thread.sleep(forTimeInterval: 2)
        keep(app.screenshot(), as: "league-paths-dark")
        try auditTray(app, "paths/4", "league-paths-dark")

        let late = try league("playoffs15", page: "Playoffs")
        let bracket = late.buttons["open bracket"].firstMatch
        for _ in 0..<6 where !bracket.isHittable { late.swipeUp() }
        bracket.tap()
        XCTAssertTrue(late.staticTexts["shows bracket"].waitForExistence(timeout: 20), "The bracket didn't open")
        Thread.sleep(forTimeInterval: 2)
        keep(late.screenshot(), as: "league-bracket-light")
        try auditTray(late, "bracket", "league-bracket-light")

        late.buttons["route bracket"].firstMatch.tap()
        let champions = late.buttons["open champions"].firstMatch
        for _ in 0..<4 where !champions.isHittable { late.swipeUp() }
        champions.tap()
        XCTAssertTrue(late.staticTexts["shows champions"].waitForExistence(timeout: 20), "The champions didn't open")
        Thread.sleep(forTimeInterval: 2)
        keep(late.screenshot(), as: "league-champions-light")
        try auditTray(late, "champions", "league-champions-light")
    }

    @MainActor func testSeason() throws {
        continueAfterFailure = true
        let app = try league("wk13", page: "Playoffs", "-appearance", "dark")
        app.buttons["open season"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["shows season"].waitForExistence(timeout: 20), "No season was played")
        app.buttons["again"].firstMatch.tap()
        let tally = app.staticTexts["tally"].firstMatch
        XCTAssertTrue(tally.waitForExistence(timeout: 20) && tally.label.contains("of 2"), "The second wasn't counted")
        Thread.sleep(forTimeInterval: 2)
        keep(app.screenshot(), as: "league-season-dark")
        try auditTray(app, "season", "league-season-dark")
    }

    @MainActor func testLargest() throws {
        continueAfterFailure = true
        let app = try league("wk13", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
        for page in ["Power", "Standings", "Playoffs"] {
            app.segmentedControls.buttons[page].tap()
            Thread.sleep(forTimeInterval: 2)
            keep(app.screenshot(), as: "league-\(page.lowercased())-largest")
            try auditScreen(app, XCUIAccessibilityAuditType.all.subtracting([.dynamicType, .elementDetection]), "league-\(page)-largest")
        }
    }

    private static func place(_ rank: String) -> String { rank + (["1": "st", "2": "nd", "3": "rd"][rank] ?? "th") }

    @MainActor
    private func league(_ name: String, page: String? = nil, _ arguments: String...) throws -> XCUIApplication {
        let app = try open(name, arguments)
        app.tabBars.buttons["League"].firstMatch.tap()
        XCTAssertTrue(app.segmentedControls.firstMatch.waitForExistence(timeout: 20), "League didn't open")
        if let page { app.segmentedControls.buttons[page].tap() }
        Thread.sleep(forTimeInterval: 2)
        return app
    }
}
