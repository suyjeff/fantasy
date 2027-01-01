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
        let searching = NSPredicate(format: "label CONTAINS 'Searching'")
        XCTAssertTrue(app.descendants(matching: .any).matching(searching).firstMatch.waitForNonExistence(timeout: 120), "It never finishes")
        shows(app, slice.cards.items.prefix(3).map { group in
            let card = group.versions.items[0]
            // The fixtures' walk had graded one by then, which moves its odds.
            return ["Send \(card.give.items.map(\.player.name.string).joined(separator: ", ")), get", card.partner.name.string, card.gain.figure?.replacingOccurrences(of: "+", with: "plus "), card.graded.exists ? nil : card.odds.label.string]
        }, "ideas")
        keep(app.screenshot(), as: "trades-ideas-light")
        try auditScreen(app, .all, "trades-ideas-light")
        let route = "trade/\(first.key.string)"
        app.buttons["open \(route)"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["shows \(route)"].waitForExistence(timeout: 20), "\(route) didn't open")
        Thread.sleep(forTimeInterval: 2)
        keep(app.screenshot(), as: "trades-trade-light")
        try auditTray(app, route, "trades-trade-light")

        tap(app, "share this")
        let card = app.staticTexts["card"].firstMatch
        XCTAssertTrue(card.waitForExistence(timeout: 30), "Nothing says what is sent")
        let sent = try Fixture.read("wk13", "shareTrade")
        XCTAssertTrue(card.label.hasPrefix("Trade idea for \(sent.to.name.string)"), card.label)
        XCTAssertTrue(app.buttons["Share Link"].firstMatch.exists, "There is no link")
        Thread.sleep(forTimeInterval: 2)
        keep(app.screenshot(), as: "trades-share-light")
        try auditTray(app, "share/\(first.key.string)", "trades-share-light")
        app.buttons["route share/\(first.key.string)"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["shows \(route)"].waitForExistence(timeout: 20), "It doesn't go back")

        // The best two, side by side.
        let second = slice.cards.items[1].versions.items[0].key.string
        tap(app, "compare this")
        app.buttons["route \(route)"].firstMatch.tap()
        reach(app.buttons["open trade/\(second)"].firstMatch, app)
        app.buttons["open trade/\(second)"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["shows trade/\(second)"].waitForExistence(timeout: 20), "\(second) didn't open")
        tap(app, "compare this")
        tap(app, "open compare")
        XCTAssertTrue(app.staticTexts["shows compare"].waitForExistence(timeout: 20), "They aren't side by side")
        let measure = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Expert value, Trade A ' AND label CONTAINS ', Trade B '")).firstMatch
        XCTAssertTrue(measure.waitForExistence(timeout: 10), "They aren't in columns")
        Thread.sleep(forTimeInterval: 2)
        keep(app.screenshot(), as: "trades-compare-light")
        try auditTray(app, "compare", "trades-compare-light")
    }

    @MainActor func testTargets() throws {
        continueAfterFailure = true
        let app = try trades("wk13", "-appearance", "dark")
        go(app, to: "Trades", "Targets")
        let slice = try Fixture.read("wk13", "targets")
        let first = slice.rows.items[0]
        XCTAssertTrue(app.buttons["open player/\(first.player.id.string)"].firstMatch.waitForExistence(timeout: 20), "\(first.player.name.string) isn't there")
        shows(app, slice.rows.items.map { [$0.player.name.string, $0.team.name.string, $0.add.figure, $0.ownerCost.figure] }, "targets")
        keep(app.screenshot(), as: "trades-targets-dark")
        pick("Team Needs", from: "Show", app)
        shows(app, slice.needs.items.map { [$0.team.name.string] + $0.holes.items.filter { $0.big.isTrue }.map { "\($0.pos.string) \($0.pts.text.string.dropFirst())" } }, "needs")
        keep(app.screenshot(), as: "trades-needs-dark")
        try auditScreen(app, XCUIAccessibilityAuditType.all.subtracting(.dynamicType), "trades-needs-dark")
    }

    @MainActor func testClosed() throws {
        continueAfterFailure = true
        let app = try trades("playoffs15")
        let look = app.buttons["Show Ideas"].firstMatch
        XCTAssertTrue(look.waitForExistence(timeout: 20), "Nothing says that trades are closed")
        keep(app.screenshot(), as: "trades-closed-light")
        look.tap()
        let first = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'open trade/'")).firstMatch
        XCTAssertTrue(first.waitForExistence(timeout: 120), "There is nothing to look at")
    }

    /// A trade built by hand prices as the engine prices it, and is still there after a swipe down, another tab and the app
    /// being closed.
    @MainActor func testBuilder() throws {
        continueAfterFailure = true
        var app = try trades("wk13")
        app.buttons["build"].firstMatch.tap()
        XCTAssertTrue(app.navigationBars["Trade Builder"].waitForExistence(timeout: 10), "The builder didn't open")
        let with = app.buttons["with 12"].firstMatch
        XCTAssertTrue(with.waitForExistence(timeout: 20), "There is nobody to trade with")
        with.tap()
        for (team, players) in [("4", ["2449", "7553", "12481"]), ("12", ["6770"])] {
            let roster = app.buttons["roster \(team)"].firstMatch
            XCTAssertTrue(roster.waitForExistence(timeout: 20), "\(team) has no side")
            reach(roster, app)
            roster.tap()
            for player in players {
                let row = app.buttons["put \(player)"].firstMatch
                XCTAssertTrue(row.waitForExistence(timeout: 20), "\(player) isn't on \(team)")
                reach(row, app)
                row.tap()
            }
            if team == "12" { keep(app.screenshot(), as: "trades-roster-light") }
            app.navigationBars.buttons.firstMatch.tap()
        }
        let deal = try Fixture.read("wk13", "deal")
        let net = said(deal.net.text.string)
        let verdict = app.staticTexts["verdict"].firstMatch
        let priced = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label CONTAINS %@ AND label CONTAINS %@", net, deal.odds.label.string), object: verdict)
        XCTAssertEqual(XCTWaiter().wait(for: [priced], timeout: 20), .completed, "\(verdict.label) isn't \(net)")
        keep(app.screenshot(), as: "trades-builder-light")
        try auditScreen(app, XCUIAccessibilityAuditType.all.subtracting(.dynamicType), "trades-builder-light")

        app.buttons["Close"].firstMatch.tap()
        // A game is on, so your score has the place over the tab bar, and the way back is on the tab itself.
        XCTAssertTrue(app.buttons["Resume Trade"].firstMatch.waitForExistence(timeout: 10), "There is no way back to it")
        app.terminate()
        app = try trades("wk13", "-draft")
        let resume = app.buttons["Resume Trade"].firstMatch
        XCTAssertTrue(resume.waitForExistence(timeout: 10), "It is gone after the app was closed")
        resume.tap()
        XCTAssertTrue(app.staticTexts["verdict"].firstMatch.waitForExistence(timeout: 20) && app.staticTexts["verdict"].firstMatch.label.contains(net), "The draft isn't what it was")
        app.buttons["Discard"].firstMatch.tap()
        XCTAssertTrue(app.buttons["Undo Discard"].firstMatch.waitForExistence(timeout: 10), "There is no way back")
    }

    /// With no game on, a trade left half built waits over the tab bar, on every tab.
    @MainActor func testDraft() throws {
        continueAfterFailure = true
        let app = try trades("superflex9")
        app.buttons["build"].firstMatch.tap()
        let with = app.buttons["with 6"].firstMatch
        XCTAssertTrue(with.waitForExistence(timeout: 20), "There is nobody to trade with")
        with.tap()
        XCTAssertTrue(app.buttons["roster 6"].firstMatch.waitForExistence(timeout: 20), "6 has no side")
        app.buttons["Close"].firstMatch.tap()
        app.tabBars.buttons["Team"].firstMatch.tap()
        let draft = app.buttons["draft"].firstMatch
        XCTAssertTrue(draft.waitForExistence(timeout: 10), "It isn't over the tab bar")
        Thread.sleep(forTimeInterval: 1)
        keep(app.screenshot(), as: "trades-draft-light")
        draft.tap()
        XCTAssertTrue(app.buttons["roster 6"].firstMatch.waitForExistence(timeout: 20), "It doesn't open what was left")
    }

    /// A link to a trade opens the builder on it, and one from another league says why it doesn't.
    @MainActor func testLinks() throws {
        continueAfterFailure = true
        let sent = try Fixture.read("wk13", "shareTrade")
        let app = follow(sent.link.string)
        XCTAssertTrue(app.staticTexts["verdict"].firstMatch.waitForExistence(timeout: 90), "The builder didn't open")
        Thread.sleep(forTimeInterval: 2)
        keep(app.screenshot(), as: "trades-link-light")
        // Another while the builder is up takes its place.
        let second = follow(sent.link.string, "-then", "https://ff.sujeff.com/?league=999&reveal=9")
        XCTAssertTrue(second.alerts["Can’t Open That Link"].waitForExistence(timeout: 90), "A link over the builder says nothing")
        XCTAssertFalse(second.staticTexts["verdict"].exists, "The builder is still up")
        let reveal = follow(sent.link.string, "-then", try Fixture.read("wk13", "reveal").link.string)
        XCTAssertTrue(reveal.staticTexts["verdict"].firstMatch.waitForExistence(timeout: 90), "The builder didn't open")
        XCTAssertTrue(reveal.buttons["skip"].firstMatch.waitForExistence(timeout: 30) || reveal.buttons["Replay"].firstMatch.exists, "The reveal didn't open over the builder")
        let other = follow("https://ff.sujeff.com/?league=999&reveal=9")
        XCTAssertTrue(other.alerts["Can’t Open That Link"].waitForExistence(timeout: 90), "Nothing says it can't")
        keep(other.screenshot(), as: "link-elsewhere-light")
    }
    /// Not `open`, which waits for what the link's screen covers.
    @MainActor private func follow(_ link: String, _ more: String...) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-fixture", "wk13", "-appearance", "light", "-link", link] + more
        app.launch()
        return app
    }

    /// Taps a button by its identifier. The page under a tray can have the same one, out of reach.
    @MainActor private func tap(_ app: XCUIApplication, _ name: String) {
        let all = app.buttons.matching(identifier: name)
        XCTAssertTrue(all.firstMatch.waitForExistence(timeout: 10), "There is no \(name)")
        for _ in 0..<8 {
            if let button = (0..<all.count).map({ all.element(boundBy: $0) }).first(where: { $0.isHittable }) { return button.tap() }
            app.swipeUp(velocity: .slow)
        }
        XCTFail("\(name) can't be reached")
    }

    @MainActor
    private func trades(_ league: String, _ arguments: String...) throws -> XCUIApplication {
        let app = try open(league, arguments)
        go(app, to: "Trades")
        return app
    }
}
