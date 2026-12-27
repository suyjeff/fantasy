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
        for (tab, pages) in [("Team", ["Lineup", "Waivers", "Roster"]), ("Trades", ["Ideas", "Targets"]), ("League", ["Power", "Standings", "Playoffs"])] {
            app.tabBars.buttons[tab].firstMatch.tap()
            for page in pages {
                app.segmentedControls.buttons[page].firstMatch.tap()
                Thread.sleep(forTimeInterval: page == "Ideas" ? 20 : 2)
                keep(app.screenshot(), as: "names-\(page.lowercased())")
                if page == "Playoffs" || page == "Ideas" {
                    app.swipeUp()
                    keep(app.screenshot(), as: "names-\(page.lowercased())-2")
                    app.swipeDown()
                }
            }
        }
        app.buttons["What If…"].firstMatch.tap()
        XCTAssertTrue(app.buttons["pick 13:4:8 4"].firstMatch.waitForExistence(timeout: 60), "There is no game to pick")
        keep(app.screenshot(), as: "names-whatif")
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
