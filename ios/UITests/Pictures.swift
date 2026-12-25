import XCTest

extension XCTestCase {
    /// Keeps a picture, which CI publishes under its name (.github/workflows/ios.yml).
    @MainActor
    func keep(_ screenshot: XCUIScreenshot, as name: String) {
        let attachment = XCTAttachment(screenshot: screenshot)
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
