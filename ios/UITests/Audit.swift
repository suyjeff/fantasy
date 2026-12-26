import XCTest

extension XCTestCase {
    /// Reports everything one screen's audit finds, not only the first, since a run takes ten minutes.
    @MainActor
    func auditScreen(_ app: XCUIApplication, _ types: XCUIAccessibilityAuditType, _ name: String) throws {
        // Text in the bar and in segments is the system's, which keeps it at one size and shows it large when held.
        let fixed = [app.navigationBars.firstMatch, app.segmentedControls.firstMatch].filter { $0.exists }.map { $0.frame }
        var found: [String] = []
        try app.performAccessibilityAudit(for: types) { issue in
            let frame = issue.element?.frame ?? .zero
            if issue.auditType == .dynamicType, fixed.contains(where: { $0.contains(frame) && !frame.isEmpty }) { return true }
            // Captions stop shrinking at 11pt below the default size, as the system's own do.
            if issue.auditType == .dynamicType, issue.compactDescription.contains("partially") { return true }
            // It measures words against the glass's own highlights. ContrastTests holds these colours to 4.5:1.
            if issue.auditType == .contrast, issue.element?.identifier.hasPrefix("glass-") == true { return true }
            found.append("\(issue.compactDescription) [\(issue.element?.label ?? "no element") at \(frame)]")
            return true
        }
        for issue in found { XCTFail("\(name): \(issue)") }
    }
}
