import XCTest

/// The reveal against what the engine said (ios/Fixtures): wherever it is tapped, it ends on the same ranking.
final class RevealTests: XCTestCase {
    @MainActor func testSkips() throws {
        continueAfterFailure = true
        let app = try open("wk5")
        let slice = try Fixture.read("wk5", "reveal")
        let ranking = slice.teams.items.sorted { Int($0.rank.string)! < Int($1.rank.string)! }.map(\.team.name.string)
        let card = app.buttons["reveal \(slice.week.string)"].firstMatch
        XCTAssertTrue(card.waitForExistence(timeout: 20), "There is no reveal to open")
        card.tap()
        Thread.sleep(forTimeInterval: 1.5)
        keep(app.screenshot(), as: "reveal-face")
        // From the empty places to the crown, through all of it.
        for wait in stride(from: 0.0, through: 9.5, by: 0.5) {
            if wait > 0 { app.buttons["Replay"].firstMatch.tap() }
            Thread.sleep(forTimeInterval: wait)
            if wait == 4 { keep(app.screenshot(), as: "reveal-counting") }
            // It may just have finished by itself.
            let skip = app.buttons["skip"].firstMatch
            if skip.exists { app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }
            XCTAssertTrue(app.buttons["Replay"].firstMatch.waitForExistence(timeout: 15), "Tapped at \(wait) s it didn't end")
            try holds(app, ranking, "at \(wait) s")
        }
        keep(app.screenshot(), as: "reveal-ranking")
        app.buttons["Share"].firstMatch.tap()
        XCTAssertTrue(app.buttons["Share Link"].firstMatch.waitForExistence(timeout: 5), "There is no link")
        XCTAssertTrue(app.buttons["Share Picture"].firstMatch.isEnabled, "There is no picture of it")
        keep(app.screenshot(), as: "reveal-share")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.9)).tap()
        XCTAssertTrue(app.buttons["Share Link"].firstMatch.waitForNonExistence(timeout: 5), "The menu didn't close")
        app.swipeUp()
        keep(app.screenshot(), as: "reveal-recap")
        try auditScreen(app, XCUIAccessibilityAuditType.all.subtracting(.dynamicType), "reveal-recap")
        app.buttons["Close"].firstMatch.tap()
        XCTAssertTrue(app.tabBars.firstMatch.waitForExistence(timeout: 10), "It didn't close")
    }

    /// The largest text goes straight to the ranking.
    @MainActor func testLargest() throws {
        let app = try open("wk5", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
        let card = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'reveal '")).firstMatch
        for _ in 0..<4 where !card.isHittable { app.swipeUp() }
        card.tap()
        XCTAssertTrue(app.buttons["Replay"].firstMatch.waitForExistence(timeout: 10), "It didn't go to the ranking")
        keep(app.screenshot(), as: "reveal-largest")
    }

    @MainActor private func holds(_ app: XCUIApplication, _ ranking: [String], _ when: String) throws {
        let rows = try Seen.all(app.snapshot()).filter { $0.id.hasPrefix("rank ") }
        let seen = Dictionary(rows.map { ($0.id, $0.label) }, uniquingKeysWith: { first, _ in first })
        for (index, name) in ranking.enumerated() {
            XCTAssertTrue(seen["rank \(index + 1)"]?.contains(name) == true, "\(when): \(index + 1) is \(seen["rank \(index + 1)"] ?? "nobody"), not \(name)")
        }
    }
}
