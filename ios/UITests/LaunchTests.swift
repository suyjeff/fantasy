import XCTest

/// Opens the app and keeps a picture of each tab, light and dark. CI publishes every picture a test keeps
/// (.github/workflows/ios.yml).
final class LaunchTests: XCTestCase {
    @MainActor
    func testEveryTabOpens() {
        continueAfterFailure = false
        let app = XCUIApplication()
        for (name, appearance) in [("light", XCUIDevice.Appearance.light), ("dark", .dark)] {
            XCUIDevice.shared.appearance = appearance
            app.launch()
            for tab in ["Week", "Team", "Trades", "League"] {
                app.tabBars.buttons[tab].tap()
                XCTAssertTrue(app.navigationBars[tab].waitForExistence(timeout: 10), "\(tab) didn't open")
                keep(app.screenshot(), as: "\(tab.lowercased())-\(name)")
            }
        }
    }

    @MainActor
    private func keep(_ screenshot: XCUIScreenshot, as name: String) {
        let attachment = XCTAttachment(screenshot: screenshot)
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
