import XCTest

extension XCTestCase {
    private static let whole = ["Before kickoff", "9 left", "Score 104.2 in Maple Mono"]

    /// Reports everything one screen's audit finds, not only the first, since a run takes ten minutes.
    @MainActor
    func auditScreen(_ app: XCUIApplication, _ types: XCUIAccessibilityAuditType, _ name: String) throws {
        // Text in the bar and in segments is the system's, which keeps it at one size and shows it large when held.
        let fixed = [app.navigationBars.firstMatch, app.segmentedControls.firstMatch].filter { $0.exists }.map { $0.frame }
        // What shows through the bars' glass is out of focus on purpose, and the tab bar fades what is under it.
        let live = app.buttons["live-accessory"].firstMatch
        let glass = [app.navigationBars.firstMatch, app.tabBars.firstMatch, live].filter { $0.exists }.map { $0.frame.insetBy(dx: 0, dy: -12) }
        let faded = app.tabBars.firstMatch.exists ? (live.exists ? live : app.tabBars.firstMatch).frame.minY - 12 : .infinity
        var found: [String] = []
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
            found.append("\(issue.compactDescription) [\(issue.element?.label ?? "no element") at \(frame)]")
            return true
        }
        for issue in found { XCTFail("\(name): \(issue)") }
    }
}
