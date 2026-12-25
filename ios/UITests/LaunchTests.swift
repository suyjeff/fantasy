import UIKit
import XCTest

/// Opens the app and keeps a picture of each tab, light and dark. CI publishes every picture a test keeps
/// (.github/workflows/ios.yml).
final class LaunchTests: XCTestCase {
    @MainActor
    func testEveryTabOpens() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        // The app takes its appearance at launch: XCUIDevice's own switch left it light on GitHub's simulator.
        for appearance in ["light", "dark"] {
            app.launchArguments = ["-appearance", appearance]
            app.launch()
            for tab in ["Week", "Team", "Trades", "League"] {
                app.tabBars.buttons[tab].tap()
                XCTAssertTrue(app.navigationBars[tab].waitForExistence(timeout: 10), "\(tab) didn't open")
                let screenshot = app.screenshot()
                keep(screenshot, as: "\(tab.lowercased())-\(appearance)")
                let isDark = try brightness(of: screenshot) < 0.5
                XCTAssertEqual(isDark, appearance == "dark", "\(tab) isn't \(appearance)")
            }
        }
    }

    /// The picture's average brightness, from 0 (black) to 1 (white).
    @MainActor
    private func brightness(of screenshot: XCUIScreenshot) throws -> Double {
        let image = try XCTUnwrap(screenshot.image.cgImage)
        let context = try XCTUnwrap(CGContext(
            data: nil, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 1,
            space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue))
        context.interpolationQuality = .medium
        context.draw(image, in: CGRect(x: 0, y: 0, width: 1, height: 1))
        let pixel = try XCTUnwrap(context.data).load(as: UInt8.self)
        return Double(pixel) / 255
    }

    @MainActor
    private func keep(_ screenshot: XCUIScreenshot, as name: String) {
        let attachment = XCTAttachment(screenshot: screenshot)
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
