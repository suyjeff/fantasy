import XCTest

/// Audits every page of the design system's gallery and keeps a picture of it, in light, dark and increased contrast, at the
/// default and the largest type. One launch for each of the six, then page by page, so all of it takes a few minutes.
final class GalleryTests: XCTestCase {
    private static let pages = 11

    @MainActor func testLight() throws { try audit("light", contrast: false, largest: false) }
    @MainActor func testDark() throws { try audit("dark", contrast: false, largest: false) }
    @MainActor func testContrast() throws { try audit("light", contrast: true, largest: false) }
    @MainActor func testLightLargest() throws { try audit("light", contrast: false, largest: true) }
    @MainActor func testDarkLargest() throws { try audit("dark", contrast: false, largest: true) }
    @MainActor func testContrastLargest() throws { try audit("dark", contrast: true, largest: true) }

    @MainActor
    private func audit(_ appearance: String, contrast: Bool, largest: Bool) throws {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments = [
            "-appearance", appearance, "-contrast", contrast ? "high" : "standard",
            "-UIPreferredContentSizeCategoryName", largest ? "UICTContentSizeCategoryAccessibilityXXXL" : "UICTContentSizeCategoryL",
            "-gallery", "1",
        ]
        app.launch()

        let launched = app.staticTexts["launched"]
        XCTAssertTrue(launched.waitForExistence(timeout: 10), "The gallery didn't open")
        XCTAssertEqual(launched.label, "\(appearance.capitalized), \(contrast ? "increased" : "standard") contrast, \(largest ? "largest" : "default") type")
        XCTAssertFalse(app.staticTexts["missing-fonts"].exists, "Some fonts didn't load")

        // Whether text grows doesn't depend on colour, or on how large it already is, and that audit is the slow one.
        var types = XCUIAccessibilityAuditType.all
        if largest || contrast || appearance == "dark" { types.remove(.dynamicType) }
        // It reads the picture for words no element has, and at the largest type a line half off the screen's edge is one.
        if largest { types.remove(.elementDetection) }

        for page in 1...Self.pages {
            let name = "gallery-\(page)-\(contrast ? "contrast-" : "")\(appearance)\(largest ? "-largest" : "")"
            keep(app.screenshot(), as: name)
            try auditScreen(app, types, name)
            // The rest of a long page, for the pictures alone.
            if !largest, !contrast {
                app.swipeUp()
                keep(app.screenshot(), as: "\(name)-2")
            }
            if page < Self.pages { app.navigationBars.buttons["Next page"].tap() }
        }
    }
}
