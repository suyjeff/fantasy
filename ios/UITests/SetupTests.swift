import XCTest

/// From a clean install to Week, on a recorded network (`Recorded` in Packages/Data): who has which leagues is said there.
final class SetupTests: XCTestCase {
    @MainActor func testOneLeague() throws {
        continueAfterFailure = true
        let app = launch("-clean")
        keep(app.screenshot(), as: "setup-light")
        try auditScreen(app, .all, "setup-light")
        find("@manager1 ", in: app)
        try opens(app, "Fixture League")
        // The next launch opens it by itself.
        let again = launch()
        try opens(again, "Fixture League")
    }

    @MainActor func testTwoLeagues() throws {
        continueAfterFailure = true
        let app = launch("-clean", "-appearance", "dark")
        find("manager5", in: app)
        XCTAssertTrue(app.buttons["pick Fixture League 2"].waitForExistence(timeout: 20), "The second league isn't there")
        XCTAssertTrue(app.buttons["pick Fixture League"].exists, "The first league isn't there")
        Thread.sleep(forTimeInterval: 1)
        keep(app.screenshot(), as: "setup-leagues-dark")
        try auditScreen(app, XCUIAccessibilityAuditType.all.subtracting(.dynamicType), "setup-leagues-dark")
        app.buttons["pick Fixture League 2"].tap()
        try opens(app, "Fixture League 2")

        // Another league, from the menu that holding the button opens. A tap opens Settings.
        for tries in 0..<3 {
            button(app).press(forDuration: 1.2)
            Thread.sleep(forTimeInterval: 1)
            if tries == 0 { keep(app.screenshot(), as: "league-menu-dark") }
            // The page can be drawn again under an open menu, which shuts it.
            let other = app.buttons["Fixture League"].firstMatch
            if other.exists { other.tap() }
            Thread.sleep(forTimeInterval: 1)
            settings(app)
            let open = isOpen(app, "Fixture League", within: 5)
            app.buttons["route settings"].tap()
            Thread.sleep(forTimeInterval: 1)
            if open { break }
        }
        try opens(app, "Fixture League")

        // A season with no league opens nothing, and Settings is the way back.
        settings(app)
        choose("2025", from: "Season", in: app)
        XCTAssertTrue(app.staticTexts["Couldn’t Open Your League"].waitForExistence(timeout: 30), "2025 opened")
        app.buttons["Open Settings"].tap()
        choose("2026", from: "Season", in: app)
        try opens(app, "Fixture League")
    }

    @MainActor func testNone() throws {
        continueAfterFailure = true
        let app = launch("-clean")
        for (name, words) in [("newcomer", "This user has no Sleeper leagues in 2026. Try another username."), ("nobody", "No Sleeper user is named nobody. Check the spelling.")] {
            find(name, in: app)
            XCTAssertTrue(app.staticTexts[words].waitForExistence(timeout: 20), "\(name) isn't told \(words)")
        }
        keep(app.screenshot(), as: "setup-nobody")
        app.buttons["ESPN"].tap()
        find("7654321", in: app)
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'is private'")).firstMatch.waitForExistence(timeout: 30), "A private league isn't called one")
        keep(app.screenshot(), as: "setup-private")
    }

    @MainActor func testEspn() throws {
        continueAfterFailure = true
        let app = launch("-clean")
        app.buttons["ESPN"].tap()
        find("https://fantasy.espn.com/football/league?leagueId=1234567", in: app)
        let team = app.buttons["pick Dense Tables"]
        XCTAssertTrue(team.waitForExistence(timeout: 30), "The league's teams aren't there")
        Thread.sleep(forTimeInterval: 1)
        keep(app.screenshot(), as: "setup-espn")
        if !team.isHittable { app.swipeUp() }
        team.tap()
        try opens(app, "Public League")
        keep(app.screenshot(), as: "week-espn")
    }

    @MainActor func testSettings() throws {
        continueAfterFailure = true
        for appearance in ["light", "dark"] {
            let app = try open("wk13", "-appearance", appearance)
            settings(app)
            app.swipeUp()
            Thread.sleep(forTimeInterval: 1)
            keep(app.screenshot(), as: "settings-\(appearance)")
            try auditScreen(app, XCUIAccessibilityAuditType.all.subtracting(appearance == "dark" ? .dynamicType : []), "settings-\(appearance)")
            guard appearance == "light" else { continue }
            let weeks = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Trades and free agents are valued on'")).firstMatch
            let was = weeks.label
            choose("Regular Season", from: "Weeks ahead", in: app)
            let changed = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label != %@", was), object: weeks)
            XCTAssertEqual(XCTWaiter().wait(for: [changed], timeout: 60), .completed, "The weeks didn't change")
            keep(app.screenshot(), as: "settings-regular-season")
        }
    }

    @MainActor func testEraseEverything() throws {
        continueAfterFailure = true
        let app = launch("-clean")
        find("manager1", in: app)
        try opens(app, "Fixture League")
        settings(app)
        app.swipeUp()
        app.buttons["Clear Cache"].tap()
        app.buttons["route settings"].tap()
        try opens(app, "Fixture League")
        settings(app)
        app.swipeUp()
        app.swipeUp()
        app.buttons["Erase Everything…"].tap()
        let sure = app.buttons["Erase Everything"].firstMatch
        XCTAssertTrue(sure.waitForExistence(timeout: 10), "It doesn't ask first")
        keep(app.screenshot(), as: "settings-erase")
        sure.tap()
        XCTAssertTrue(app.textFields["Sleeper username"].waitForExistence(timeout: 20), "It doesn't ask for a league again")
        let again = launch()
        XCTAssertTrue(again.textFields["Sleeper username"].waitForExistence(timeout: 20), "The league is still there")
    }

    // ---------- Getting about ----------

    @MainActor
    private func launch(_ arguments: String...) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-recorded"] + (arguments.contains("-appearance") ? [] : ["-appearance", "light"]) + arguments
        app.launch()
        return app
    }
    /// Types a username or an ID in place of what is there, and looks.
    @MainActor
    private func find(_ words: String, in app: XCUIApplication) {
        let field = app.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 20), "There is no field")
        field.tap()
        let old = field.value as? String ?? ""
        if old != field.placeholderValue { field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: old.count)) }
        field.typeText(words + "\n")
    }
    /// Waits for Week, read, built and read again, and for the league's name in Settings.
    @MainActor
    private func opens(_ app: XCUIApplication, _ league: String) throws {
        let ready = NSPredicate(format: "label BEGINSWITH 'Updated'")
        XCTAssertTrue(app.staticTexts.matching(identifier: "freshness").matching(ready).firstMatch.waitForExistence(timeout: 120), "\(league) didn't open")
        XCTAssertEqual(app.staticTexts["title"].firstMatch.label, "Week 13", "It isn't on Week")
        settings(app)
        XCTAssertTrue(isOpen(app, league, within: 10), "\(league) isn't the one open")
        app.buttons["route settings"].tap()
        Thread.sleep(forTimeInterval: 1)
    }
    /// Whether Settings names it as the open one: what the menu is set to, or, where there is only one, said with its setting.
    @MainActor
    private func isOpen(_ app: XCUIApplication, _ league: String, within seconds: Double) -> Bool {
        let named = NSPredicate(format: "label == %@ OR (label == 'League' AND value == %@)", "League, \(league)", league)
        return app.descendants(matching: .any).matching(named).firstMatch.waitForExistence(timeout: seconds)
    }
    /// The button beside Week's title. The tab bar has a League too.
    @MainActor
    private func button(_ app: XCUIApplication) -> XCUIElement { app.buttons.matching(NSPredicate(format: "label == 'League and settings'")).firstMatch }
    @MainActor
    private func settings(_ app: XCUIApplication) {
        let gear = button(app)
        XCTAssertTrue(gear.waitForExistence(timeout: 10), "There is no way to Settings")
        gear.tap()
        XCTAssertTrue(app.descendants(matching: .any)["shows settings"].firstMatch.waitForExistence(timeout: 10), "Settings didn't open")
    }
    @MainActor
    private func choose(_ option: String, from menu: String, in app: XCUIApplication) {
        let button = app.buttons[menu].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 10), "There is no \(menu)")
        button.tap()
        // The menu over it has the last of that name.
        let options = app.buttons.matching(NSPredicate(format: "label == %@ OR label BEGINSWITH %@", option, option + ","))
        XCTAssertTrue(options.firstMatch.waitForExistence(timeout: 5), "\(menu) has no \(option)")
        options.element(boundBy: options.count - 1).tap()
    }
}
