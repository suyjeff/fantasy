import XCTest

/// Every screen with the names people really give their teams (TestLeagues/Names.swift), to be looked at. What the audits can
/// tell is asked of the pages; whether a long name leaves its row in one piece is for the pictures.
final class NamesTests: XCTestCase {
    @MainActor func testPages() throws {
        continueAfterFailure = true
        let app = try open("names13", "-appearance", "light")
        keep(app.screenshot(), as: "names-week")
        app.swipeUp()
        keep(app.screenshot(), as: "names-week-2")
        // The bar shrinks on the way down, and its other tabs with it.
        app.swipeDown()
        for (tab, pages) in [("Team", ["Lineup", "Waivers", "Roster"]), ("Trades", ["Ideas", "Targets"]), ("League", ["Power Rank", "Bracket", "Standings"])] {
            for page in pages {
                go(app, to: tab, page)
                Thread.sleep(forTimeInterval: page == "Ideas" ? 20 : 2)
                let name = "names-\(page.lowercased().replacingOccurrences(of: " ", with: "-"))"
                keep(app.screenshot(), as: name)
                if page == "Bracket" || page == "Ideas" {
                    app.swipeUp()
                    keep(app.screenshot(), as: "\(name)-2")
                    app.swipeDown()
                }
            }
        }
        app.buttons["open scenarios"].firstMatch.tap()
        // The games that matter most are at the top once they are known, and until then every game is under the teams.
        XCTAssertTrue(app.staticTexts["Games That Matter Most to You"].waitForExistence(timeout: 60), "No game matters")
        keep(app.screenshot(), as: "names-scenarios")
    }

    @MainActor func testTrays() throws {
        continueAfterFailure = true
        let app = try open("names13", "-appearance", "dark")
        let matchup = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'open matchup/'")).firstMatch
        matchup.tap()
        Thread.sleep(forTimeInterval: 2)
        keep(app.screenshot(), as: "names-matchup")
        app.buttons["open team/4"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["shows team/4"].waitForExistence(timeout: 20), "The team didn't open")
        Thread.sleep(forTimeInterval: 1)
        keep(app.screenshot(), as: "names-team")
        app.swipeUp()
        Thread.sleep(forTimeInterval: 1)
        keep(app.screenshot(), as: "names-team-2")
    }
}
