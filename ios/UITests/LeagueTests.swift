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
