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
        pick("Projected Points", from: "Ranked by", app)
        keep(app.screenshot(), as: "league-forecast-light")
        app.buttons["open team/\(rows[0].team.id.string)"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["shows team/\(rows[0].team.id.string)"].waitForExistence(timeout: 20), "The team didn't open")
    }

    @MainActor func testStandings() throws {
        continueAfterFailure = true
        let app = try league("wk13", page: "Standings", "-appearance", "dark")
        let rows = try Fixture.read("wk13", "standings").rows.items
        shows(app, rows.map { [Self.place($0.seed.string), $0.team.name.string, $0.record.string, $0.pf.figure] }, "points scored")
        keep(app.screenshot(), as: "league-standings-dark")
        pick("Playoff Odds", from: "Show", app)
        shows(app, rows.map { [Self.place($0.seed.string), $0.team.name.string, $0.playoffs.figure] }, "playoff odds")
        try auditScreen(app, XCUIAccessibilityAuditType.all.subtracting(.dynamicType), "league-standings-dark")
    }

    @MainActor func testPlayoffs() throws {
        continueAfterFailure = true
        let app = try league("playoffs15", page: "Standings", "-appearance", "dark")
        // Once the bracket is set, the odds left are the title's.
        pick("Title Odds", from: "Show", app)
        let odds = Dictionary(try Fixture.read("playoffs15", "race").rows.items.map { ($0.team.id.string, $0.title.figure) }, uniquingKeysWith: { first, _ in first })
        let rows = try Fixture.read("playoffs15", "standings").rows.items
        shows(app, rows.map { [Self.place($0.seed.string), $0.team.name.string, $0.record.string, odds[$0.team.id.string] ?? nil] }, "title odds")
        keep(app.screenshot(), as: "league-standings-playoffs15-dark")

        go(app, to: "League", "Bracket")
        let round = try XCTUnwrap(try Fixture.read("playoffs15", "bracket").winners.rounds.items.first)
        for team in round.games.items.flatMap({ [$0.a.team, $0.b.team] }) where team.exists {
            XCTAssertTrue(app.buttons["open team/\(team.id.string)"].firstMatch.waitForExistence(timeout: 20), "\(team.name.string) isn't in the bracket")
        }
        Thread.sleep(forTimeInterval: 2)
        keep(app.screenshot(), as: "league-bracket-dark")
        try auditScreen(app, XCUIAccessibilityAuditType.all.subtracting(.dynamicType), "league-bracket-dark")

        app.tabBars.buttons["Week"].firstMatch.tap()
        settings(app)
        let champions = app.buttons["open champions"].firstMatch
        reach(champions, app)
        champions.tap()
        XCTAssertTrue(app.staticTexts["shows champions"].waitForExistence(timeout: 20), "The champions didn't open")
        Thread.sleep(forTimeInterval: 2)
        keep(app.screenshot(), as: "league-champions-dark")
        try auditTray(app, "champions", "league-champions-dark")
    }

    /// A result picked moves everyone's odds, to what the engine says of the same picks.
    @MainActor func testScenarios() throws {
        continueAfterFailure = true
        let app = try league("wk13", page: "Standings")
        app.buttons["open scenarios"].firstMatch.tap()
        // The teams on their way down, and then where they lie.
        for frame in 1...4 { keep(XCUIScreen.main.screenshot(), as: "league-scenarios-falling-\(frame)") }
        XCTAssertTrue(weighed(app).waitForExistence(timeout: 60), "No game has odds")
        Thread.sleep(forTimeInterval: 2)
        keep(app.screenshot(), as: "league-scenarios-light")
        let side = app.buttons["pick 13:4:8 4"].firstMatch
        reach(side, app)
        XCTAssertTrue(side.exists, "There is no game to pick")
        side.tap()
        let picked = try XCTUnwrap(try Fixture.all("wk13", "whatIf") { $0.picks.items.count == 1 }.first)
        let odds = try XCTUnwrap(picked.after.items.first { $0.team.mine.isTrue }).playoffs.figure
        let bar = app.staticTexts["what if"].firstMatch
        let settled = NSPredicate(format: "label CONTAINS %@ AND label CONTAINS '1 result picked'", said(odds ?? ""))
        XCTAssertEqual(XCTWaiter().wait(for: [XCTNSPredicateExpectation(predicate: settled, object: bar)], timeout: 30), .completed, "\(bar.label) isn't \(odds ?? "")")
        keep(app.screenshot(), as: "league-scenarios-picked-light")
        try auditScreen(app, XCUIAccessibilityAuditType.all.subtracting(.dynamicType), "league-scenarios-light")

        // The others, a week at a time, and everyone's odds under them.
        app.swipeUp()
        Thread.sleep(forTimeInterval: 1)
        keep(app.screenshot(), as: "league-scenarios-others-light")
        try auditScreen(app, XCUIAccessibilityAuditType.all.subtracting(.dynamicType), "league-scenarios-others-light")
        app.swipeUp()
        Thread.sleep(forTimeInterval: 1)
        keep(app.screenshot(), as: "league-scenarios-teams-light")
        app.buttons["Clear Picks"].firstMatch.tap()
        let reset = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label CONTAINS 'No results picked'"), object: bar)
        XCTAssertEqual(XCTWaiter().wait(for: [reset], timeout: 30), .completed, "\(bar.label) still has a pick")
        app.navigationBars["Playoff Scenarios"].buttons.firstMatch.tap()
        XCTAssertTrue(app.buttons["open scenarios"].firstMatch.waitForExistence(timeout: 10), "There is no way back to the standings")
        XCTAssertTrue(segment("Standings", of: "League", app).isHittable, "The standings have no control")
    }

    @MainActor func testPaths() throws {
        continueAfterFailure = true
        let app = try league("wk13", "-appearance", "dark")
        app.buttons["open team/4"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["shows team/4"].waitForExistence(timeout: 20), "The team didn't open")
        let paths = app.buttons["open paths/4"].firstMatch
        reach(paths, app)
        paths.tap()
        XCTAssertTrue(app.staticTexts["shows paths/4"].waitForExistence(timeout: 60), "The ways in didn't open")
        Thread.sleep(forTimeInterval: 2)
        keep(app.screenshot(), as: "league-paths-dark")
        try auditTray(app, "paths/4", "league-paths-dark")
    }

    @MainActor func testSeason() throws {
        continueAfterFailure = true
        let app = try league("wk13", page: "Standings", "-appearance", "dark")
        let season = app.buttons["open season"].firstMatch
        reach(season, app)
        season.tap()
        XCTAssertTrue(app.staticTexts["shows season"].waitForExistence(timeout: 20), "No season was played")
        app.buttons["again"].firstMatch.tap()
        let tally = app.staticTexts["tally"].firstMatch
        XCTAssertTrue(tally.waitForExistence(timeout: 20) && tally.label.hasPrefix("2 simulations"), "The second wasn't counted")
        Thread.sleep(forTimeInterval: 2)
        keep(app.screenshot(), as: "league-season-dark")
        try auditTray(app, "season", "league-season-dark")
    }

    @MainActor func testLargest() throws {
        continueAfterFailure = true
        let app = try league("wk13", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
        for page in ["Power Rank", "Standings", "Bracket"] {
            go(app, to: "League", page)
            Thread.sleep(forTimeInterval: 2)
            keep(app.screenshot(), as: "league-\(page == "Power Rank" ? "power" : page.lowercased())-largest")
            try auditScreen(app, XCUIAccessibilityAuditType.all.subtracting([.dynamicType, .elementDetection]), "league-\(page)-largest")
        }
    }

    private static func place(_ rank: String) -> String { rank + (["1": "st", "2": "nd", "3": "rd"][rank] ?? "th") }

    @MainActor
    private func league(_ name: String, page: String? = nil, _ arguments: String...) throws -> XCUIApplication {
        let app = try open(name, arguments)
        go(app, to: "League", page)
        Thread.sleep(forTimeInterval: 2)
        return app
    }
}
