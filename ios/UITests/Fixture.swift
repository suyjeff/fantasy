import XCTest

/// ios/Fixtures as the web repo wrote them, read where they lie: the simulator sees the Mac's files. Read as plain JSON, so
/// that a mistake in the app's own reading can't hide here.
@dynamicMemberLookup
struct Fixture {
    private let value: Any?

    private init(_ value: Any?) { self.value = value is NSNull ? nil : value }

    /// What a screen said first for a league.
    static func read(_ league: String, _ screen: String) throws -> Fixture { try all(league, screen)[0] }
    /// What it said each time it was asked, or asked so.
    static func all(_ league: String, _ screen: String, where asked: (Fixture) -> Bool = { _ in true }) throws -> [Fixture] {
        let file = URL(filePath: #filePath).deletingLastPathComponent().appending(path: "../Fixtures/\(league)/\(screen).json").standardizedFileURL
        return Fixture(try JSONSerialization.jsonObject(with: Data(contentsOf: file))).items.filter { asked($0.arg) }.map(\.out)
    }

    subscript(dynamicMember key: String) -> Fixture { Fixture((value as? [String: Any])?[key]) }
    var exists: Bool { value != nil }
    var items: [Fixture] { (value as? [Any] ?? []).map { Fixture($0) } }
    var string: String { value as? String ?? (value as? NSNumber)?.stringValue ?? "" }
    var isTrue: Bool { value as? Bool ?? false }
    /// A figure as it is shown; nil for a dash, which screens leave out.
    var figure: String? { [nil, "", "–"].contains(self.text.value as? String) ? nil : self.text.string }
}

/// Words as VoiceOver says them, on both sides of a comparison: "−1.2" and "minus 1.2" are the same figure.
func said(_ text: String) -> String {
    var out = text
    for (sign, word) in [("−", "minus "), ("+", "plus "), ("%", " percent"), (">", "over "), ("<", "under ")] { out = out.replacingOccurrences(of: sign, with: word) }
    return out
}

/// One element of a screen, from a snapshot of all of it: asking for each by itself takes minutes.
struct Seen {
    let id: String
    let label: String
    let frame: CGRect
    let type: XCUIElement.ElementType

    @MainActor
    static func all(_ node: any XCUIElementSnapshot) -> [Seen] {
        [Seen(id: node.identifier, label: said(node.label), frame: node.frame, type: node.elementType)] + node.children.flatMap { all($0) }
    }
}
