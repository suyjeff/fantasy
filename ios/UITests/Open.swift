import XCTest

extension XCTestCase {
    /// Opens a test league and waits until it is as the fixtures have it: read, built, played out and read again.
    @MainActor
    func open(_ league: String, _ arguments: String...) throws -> XCUIApplication { try open(league, arguments) }
    @MainActor
    func open(_ league: String, _ arguments: [String]) throws -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-fixture", league] + (arguments.contains("-appearance") ? [] : ["-appearance", "light"]) + arguments
        app.launch()
        let ready = NSPredicate(format: "label BEGINSWITH 'Updated' OR label BEGINSWITH 'Scores'")
        let line = app.staticTexts.matching(identifier: "freshness").matching(ready).firstMatch
        XCTAssertTrue(line.waitForExistence(timeout: 90), "\(league) didn't open")
        return app
    }
}
