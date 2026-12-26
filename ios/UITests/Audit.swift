import Vision
import XCTest

extension XCTestCase {
    private static let whole = ["Before kickoff", "9 left", "Score 104.2 in Maple Mono"]

    /// Reports everything one screen's audit finds, not only the first, since a run takes over half an hour.
    @MainActor
    func auditScreen(_ app: XCUIApplication, _ types: XCUIAccessibilityAuditType, _ name: String) throws {
        // Text in the bar and in segments is the system's, which keeps it at one size and shows it large when held.
        let fixed = [app.navigationBars.firstMatch, app.segmentedControls.firstMatch].filter { $0.exists }.map { $0.frame }
        // What shows through the bars' glass is out of focus on purpose, and the tab bar fades what is under it.
        let live = app.buttons["live-accessory"].firstMatch
        let glass = [app.navigationBars.firstMatch, app.tabBars.firstMatch, live].filter { $0.exists }.map { $0.frame.insetBy(dx: 0, dy: -12) }
        let faded = app.tabBars.firstMatch.exists ? (live.exists ? live : app.tabBars.firstMatch).frame.minY - 12 : .infinity
        var found: [String] = []
        var unreached = false
        try app.performAccessibilityAudit(for: types) { issue in
            let frame = issue.element?.frame ?? .zero
            if issue.auditType == .dynamicType, fixed.contains(where: { $0.contains(frame) && !frame.isEmpty }) { return true }
            // Captions stop shrinking at 11pt below the default size, as the system's own do.
            if issue.auditType == .dynamicType, issue.compactDescription.contains("partially") { return true }
            // It measures words against the glass's own highlights. ContrastTests holds these colours to 4.5:1.
            if issue.auditType == .contrast, issue.element?.identifier.hasPrefix("glass-") == true { return true }
            if issue.auditType == .contrast, !frame.isEmpty, frame.maxY > faded || glass.contains(where: { $0.intersects(frame) }) { return true }
            // Whole in every picture, on a line of their own with room to spare: what it measures is a last letter's overhang.
            if issue.auditType == .textClipped, let label = issue.element?.label, Self.whole.contains(label) { return true }
            // It never says which text, so that is looked for below.
            if issue.auditType == .elementDetection {
                unreached = true
                return true
            }
            found.append("\(issue.compactDescription) [\(issue.element?.label ?? "no element") at \(frame)]")
            return true
        }
        if unreached { found += try textOutOfReach(app).map { "No element covers the text \($0)" } }
        for issue in found { XCTFail("\(name): \(issue)") }
    }

    /// Audits a tray pulled all the way up. Part way up the system draws it a little smaller than it is, which reads as clipped
    /// text, over a page that is dimmed and out of reach, which reads as text nobody can get to.
    @MainActor
    func auditTray(_ app: XCUIApplication, _ route: String, _ name: String) throws {
        let title = app.staticTexts["shows \(route)"]
        // Whether text grows is the gallery's to audit: that one is slow.
        var types = XCUIAccessibilityAuditType.all.subtracting(.dynamicType)
        let top = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.05))
        if title.frame.minY > 200 {
            title.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 0.1, thenDragTo: top)
            Thread.sleep(forTimeInterval: 1)
        }
        // One as tall as what it holds doesn't go up.
        if title.frame.minY > 200 { types.subtract([.textClipped, .elementDetection]) } else { keep(app.screenshot(), as: "\(name)-full") }
        try auditScreen(app, types, name)
    }

    /// Text in the picture that no labelled element lies under: what VoiceOver could never reach, by name and place.
    @MainActor
    private func textOutOfReach(_ app: XCUIApplication) throws -> [String] {
        let screen = app.frame
        // A container's label says nothing of what is in it.
        let elements = Seen.all(try app.snapshot()).filter { !$0.label.isEmpty && $0.frame.height < screen.height * 0.4 }.map { $0.frame }
        let read = VNRecognizeTextRequest()
        read.recognitionLevel = .accurate
        read.usesLanguageCorrection = false
        try VNImageRequestHandler(cgImage: XCTUnwrap(app.screenshot().image.cgImage)).perform([read])
        let texts = try XCTUnwrap(read.results)
        XCTAssertFalse(texts.isEmpty, "Nothing could be read in the picture")
        return texts.compactMap { text in
            // From the bottom up, as shares of the picture.
            let box = text.boundingBox
            let frame = CGRect(
                x: box.minX * screen.width, y: (1 - box.maxY) * screen.height, width: box.width * screen.width, height: box.height * screen.height)
            // The clock is the system's.
            guard let words = text.topCandidates(1).first, words.confidence >= 0.5, frame.minY > 60 else { return nil }
            let covered = elements.contains { element in
                let shared = element.intersection(frame)
                return !shared.isNull && shared.width * shared.height >= frame.width * frame.height * 0.3
            }
            return covered ? nil : "\"\(words.string)\" at \(frame.integral)"
        }
    }
}
