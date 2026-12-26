import XCTest

final class TimingsTests: XCTestCase {
    /// The speed test runs through and has a file to share. Its times mean nothing here.
    @MainActor func testTimings() throws {
        let app = XCUIApplication()
        app.launchArguments = ["-timings", "-runs", "1", "-appearance", "light"]
        app.launch()
        app.buttons["Run"].tap()
        XCTAssertTrue(app.navigationBars.buttons["Share"].waitForExistence(timeout: 150), "The speed test didn't finish")
        keep(app.screenshot(), as: "timings")
    }
}
