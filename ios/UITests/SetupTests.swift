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

    @MainActor func testSeveralLeagues() throws {
        continueAfterFailure = true
        let app = launch("-clean", "-appearance", "dark")
        find("manager5", in: app)
        let (first, second) = (app.buttons["pick Fixture League"].firstMatch, app.buttons["pick Fixture League 2"].firstMatch)
        XCTAssertTrue(second.waitForExistence(timeout: 20), "The second league isn't there")
        XCTAssertTrue(first.exists, "The first league isn't there")
        Thread.sleep(forTimeInterval: 1)
        keep(app.screenshot(), as: "setup-leagues-dark")
        try auditScreen(app, XCUIAccessibilityAuditType.all.subtracting(.dynamicType), "setup-leagues-dark")
        let (now, other) = first.frame.minY < second.frame.minY ? ("Fixture League", "Fixture League 2") : ("Fixture League 2", "Fixture League")
        // They all have a check until one is taken off it.
        let add = app.buttons["add leagues"].firstMatch
        XCTAssertEqual(add.label, "Add 3 Leagues")
        first.tap()
        XCTAssertEqual(add.label, "Add 2 Leagues")
        first.tap()
        add.tap()
        // Once what was picked has faded.
        Thread.sleep(forTimeInterval: 0.6)
        keep(app.screenshot(), as: "setup-opening-dark")
        // The first on the list is the one that opens.
        try opens(app, now)

        // The other league, from the menu that holding the button opens. A tap opens Settings.
        for tries in 0..<3 {
            leagueButton(app).press(forDuration: 1.2)
            Thread.sleep(forTimeInterval: 1)
            if tries == 0 { keep(app.screenshot(), as: "league-menu-dark") }
            // The page can be drawn again under an open menu, which shuts it.
            let choice = app.buttons[other].firstMatch
            if choice.exists { choice.tap() }
            Thread.sleep(forTimeInterval: 1)
            settings(app)
            let open = isOpen(app, other, within: 5)
            app.buttons["route settings"].tap()
            Thread.sleep(forTimeInterval: 1)
            if open { break }
        }
        try opens(app, other)

        // A season with no league opens nothing, and Settings is the way back.
        settings(app)
        choose("2025", from: "Season", in: app)
        XCTAssertTrue(app.staticTexts["Couldn’t Open Your League"].waitForExistence(timeout: 30), "2025 opened")
        app.buttons["Open Settings"].tap()
        choose("2026", from: "Season", in: app)
        try opens(app, other)

        // The one that isn't open can go.
        settings(app)
        keep(app.screenshot(), as: "settings-leagues-dark")
        app.buttons["Remove \(now)"].firstMatch.tap()
        XCTAssertTrue(app.buttons["league \(now)"].firstMatch.waitForNonExistence(timeout: 5), "\(now) is still there")
        XCTAssertTrue(isOpen(app, other, within: 5), "\(other) went with it")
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

    @MainActor func testIcon() throws {
        continueAfterFailure = true
        let phone = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        for (icon, appearance) in [("Green", "light"), ("Purple", "dark")] {
            let app = try open("wk13", "-appearance", appearance)
            settings(app)
            let choice = app.buttons["icon \(icon)"].firstMatch
            XCTAssertTrue(choice.waitForExistence(timeout: 10), "There is no \(icon) icon")
            choice.tap()
            // iOS says so itself.
            let said = phone.alerts.buttons.firstMatch
            XCTAssertTrue(said.waitForExistence(timeout: 20), "The icon didn't change")
            keep(phone.screenshot(), as: "icon-said-\(appearance)")
            said.tap()
            XCTAssertTrue(choice.wait(for: \.isSelected, toEqual: true, timeout: 10), "\(icon) isn't marked")
            keep(app.screenshot(), as: "settings-icon-\(appearance)")
            XCUIDevice.shared.press(.home)
            Thread.sleep(forTimeInterval: 2)
            keep(phone.screenshot(), as: "icon-\(icon.lowercased())")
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
    /// Whether Settings has a check by it.
    @MainActor
    private func isOpen(_ app: XCUIApplication, _ league: String, within seconds: Double) -> Bool {
        let row = app.buttons["league \(league)"].firstMatch
        return row.waitForExistence(timeout: seconds) && row.isSelected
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
