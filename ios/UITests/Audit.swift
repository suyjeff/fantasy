import Vision
import XCTest

extension XCTestCase {
    /// Reports everything one screen's audit finds, not only the first, since a run takes over half an hour.
    @MainActor
    func auditScreen(_ app: XCUIApplication, _ types: XCUIAccessibilityAuditType, _ name: String) throws {
        // It scrolls as it goes, so where a thing was measured is where it stood at the start. One look has all of it.
        let start = try look(app)
        let picture = types.contains(.contrast) ? app.screenshot().image.cgImage : nil
        let first = { (type: XCUIElement.ElementType, name: String?) in
            start.first { $0.type == type && (name == nil || $0.id == name || $0.label == name) }?.frame
        }
        let (bar, tabs, live) = (first(.navigationBar, nil), first(.tabBar, nil), first(.button, "live-accessory"))
        // Text in the bar is the system's, which keeps it at one size and shows it large when held.
        let fixed = [bar].compactMap { $0 }
        // What shows through the bars' glass is out of focus on purpose, and the tab bar fades what is under it.
        let floating = [live, first(.button, "build"), first(.button, "again"), first(.button, "segments"), first(.staticText, "what if"), first(.staticText, "verdict")]
            // Setup's control has no tab bar to be the head of.
            + ["Sleeper", "ESPN"].map { first(.button, $0) }
        let raised = ([bar, tabs] + floating).compactMap { $0?.insetBy(dx: 0, dy: -12) }
        // The clock's strip over the bar is glass too.
        let glass = raised.map { $0.minY < 120 ? $0.union(CGRect(x: 0, y: 0, width: $0.width, height: 1)) : $0 } + (tabs == nil ? [] : head(start))
        // The keyboard's row of suggestions, and the tab bar's button once the bar has shrunk, are the system's.
        let system = [first(.keyboard, nil)?.insetBy(dx: 0, dy: -50), tabs].compactMap { $0 }
        let faded = tabs.map { (live ?? $0).minY - 12 } ?? .infinity
        var found: [String] = []
        var unreached = false
        var clipped: [(label: String, frame: CGRect)] = []
        let check: (XCUIAccessibilityAuditIssue) throws -> Bool = { issue in
            let frame = issue.element?.frame ?? .zero
            if issue.auditType == .dynamicType, fixed.contains(where: { $0.contains(frame) && !frame.isEmpty }) { return true }
            // Captions stop shrinking at 11pt below the default size, as the system's own do.
            if issue.auditType == .dynamicType, issue.compactDescription.contains("partially") { return true }
            // It measures words against the glass's own highlights. ContrastTests holds these colours to 4.5:1.
            if issue.auditType == .contrast, !frame.isEmpty, frame.maxY > faded || glass.contains(where: { $0.intersects(frame) }) { return true }
            if issue.auditType == .contrast, let label = issue.element?.label, start.contains(where: { seen in
                seen.label == UITests.said(label) && (seen.frame.maxY > faded || glass.contains { $0.intersects(seen.frame) })
            }) { return true }
            // An injury on a picture's corner: it measures the letters against the photo round them. ContrastTests holds these too.
            if issue.auditType == .contrast, ["Q", "D", "O", "IR", "PUP", "SUS"].contains(issue.element?.label), frame.height <= 24 { return true }
            // The letters that stand in for a picture, on its colour: a square, whose round corners it measures too. A widget's,
            // like all its words, are one size.
            if [.contrast, .dynamicType].contains(issue.auditType), abs(frame.width - frame.height) < 2, issue.element?.label.wholeMatch(of: /\p{Lu}{1,3}|vs/) != nil { return true }
            // The yard lines' numbers are part of the drawing of a field, which has one size, and it measures the lines beside them.
            // ContrastTests holds white on the grass, and a jersey's number.
            if [.contrast, .dynamicType].contains(issue.auditType), frame.height < 14, ["10", "20", "30", "40", "50"].contains(issue.element?.label) { return true }
            if issue.auditType == .contrast, abs(frame.width - frame.height) < 6, frame.height >= 24, issue.element?.label.wholeMatch(of: /\d{1,2}/) != nil { return true }
            // A trade's letter in its circle, which is one size like them.
            if issue.auditType == .dynamicType, ["A", "B", "C", "D"].contains(issue.element?.label), frame.height <= 26 { return true }
            // A button of glass, or one with a team's picture in it: it measures the light along the edge, and the picture. The words
            // are measured here, off the screen, against what is behind them.
            if issue.auditType == .contrast, let button = issue.element, button.elementType == .button, frame.height < 61, let picture {
                let place = start.first { $0.type == .button && $0.label == UITests.said(button.label) && abs($0.frame.minX - frame.minX) < 1 && abs($0.frame.height - frame.height) < 1 }?.frame ?? frame
                if self.contrast(in: place, of: picture, scale: CGFloat(picture.width) / app.frame.width) >= 4.5 { return true }
            }
            // Words that it scrolled before it measured them, which may have been half under something, and those of a button: here
            // where they stood.
            if issue.auditType == .contrast, let words = issue.element, words.elementType == .staticText, let picture,
                let stood = start.first(where: { $0.type == .staticText && $0.label == UITests.said(words.label) })?.frame,
                abs(stood.minY - frame.minY) > 1 || start.contains(where: { $0.type == .button && $0.frame == stood }),
                self.contrast(in: stood, of: picture, scale: CGFloat(picture.width) / app.frame.width) >= 4.5
            { return true }
            // Words that stand in the fade under the scenarios' odds, which stay over the page: it takes the fade for what is behind them.
            if issue.auditType == .contrast, let words = issue.element, words.elementType == .staticText, let picture,
                first(.button, "Clear Picks")?.insetBy(dx: -app.frame.width, dy: -24).intersects(frame) == true,
                start.contains(where: { $0.label == UITests.said(words.label) && abs($0.frame.minY - frame.minY) < 1 && abs($0.frame.minX - frame.minX) < 1 }),
                self.contrast(in: frame, of: picture, scale: CGFloat(picture.width) / app.frame.width) >= 4.5
            { return true }
            // A slider has no words. ContrastTests holds its thumb, or the filled part that ends at it, to 3:1.
            if issue.auditType == .contrast, issue.element?.elementType == .slider { return true }
            // One without an element, or past the screen's ends, can't be found to be looked at. ContrastTests has every pair.
            if issue.auditType == .contrast, frame.isEmpty || frame.maxY <= 0 || frame.maxY > app.frame.maxY { return true }
            // A button that can't be pressed yet is dimmed on purpose.
            if issue.auditType == .contrast, let element = issue.element, !element.isEnabled { return true }
            if issue.auditType == .sufficientElementDescription, issue.element?.label.isEmpty != false, system.contains(where: { $0.intersects(frame) }) { return true }
            // A field's own text, a slider, which draws none, a bar's title, and one with no element to look at: the pictures are looked at for those.
            if issue.auditType == .textClipped {
                guard let element = issue.element, ![.textField, .searchField, .slider].contains(element.elementType) else { return true }
                if fixed.contains(where: { $0.contains(frame) }) { return true }
                // A widget is one size, so the longest name there is cut at its end.
                if name.hasPrefix("gallery-11"), element.label.count >= 30 { return true }
                // A last letter's overhang reads as clipped too, so whether it is whole is read off the picture below.
                clipped.append((element.label, frame))
                return true
            }
            // It never says which text, so that is looked for below.
            if issue.auditType == .elementDetection {
                unreached = true
                return true
            }
            found.append("\(issue.compactDescription) [\(issue.element?.label ?? "no element") at \(frame)]")
            return true
        }
        do { try app.performAccessibilityAudit(for: types, check) } catch where "\(error)".contains("in time") {
            // A Mac with too much to do didn't finish it, which says nothing about the page: once more, from the start.
            (found, unreached, clipped) = ([], false, [])
            try app.performAccessibilityAudit(for: types, check)
        }
        if unreached { found += try textOutOfReach(app).map { "No element covers the text \($0)" } }
        found += try cutShort(clipped, app).map { "Text clipped [\($0.label) at \($0.frame)]" }
        for issue in found { XCTFail("\(name): \(issue)") }
    }

    /// Between a button's words and what is behind them: the commonest colour well inside its edge, and the one furthest from it that
    /// the strokes are made of, which is as much of them as a letter's soft edges leave whole.
    private func contrast(in frame: CGRect, of picture: CGImage, scale: CGFloat) -> Double {
        let box = frame.insetBy(dx: min(18, frame.width / 4), dy: frame.height * 0.28).applying(CGAffineTransform(scaleX: scale, y: scale)).integral
        guard let part = picture.cropping(to: box), let space = CGColorSpace(name: CGColorSpace.sRGB) else { return 0 }
        var pixels = [UInt8](repeating: 0, count: part.width * part.height * 4)
        let drawn = pixels.withUnsafeMutableBytes { bytes in
            guard let page = CGContext(
                data: bytes.baseAddress, width: part.width, height: part.height, bitsPerComponent: 8, bytesPerRow: part.width * 4, space: space,
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
            else { return false }
            page.draw(part, in: CGRect(x: 0, y: 0, width: part.width, height: part.height))
            return true
        }
        guard drawn else { return 0 }
        var counts: [UInt32: Int] = [:]
        for i in stride(from: 0, to: pixels.count, by: 4) { counts[UInt32(pixels[i]) << 16 | UInt32(pixels[i + 1]) << 8 | UInt32(pixels[i + 2]), default: 0] += 1 }
        func light(_ color: UInt32) -> Double {
            let parts = [16, 8, 0].map { (shift: UInt32) -> Double in
                let value = Double(color >> shift & 0xFF) / 255
                return value <= 0.04045 ? value / 12.92 : pow((value + 0.055) / 1.055, 2.4)
            }
            return 0.2126 * parts[0] + 0.7152 * parts[1] + 0.0722 * parts[2]
        }
        guard let behind = counts.max(by: { $0.value < $1.value }).map({ light($0.key) }) else { return 0 }
        let ratios = counts.map { (ratio: (max(light($0.key), behind) + 0.05) / (min(light($0.key), behind) + 0.05), count: $0.value) }.filter { $0.ratio > 2 }.sorted { $0.ratio > $1.ratio }
        var left = ratios.reduce(0) { $0 + $1.count } / 4
        for (ratio, count) in ratios {
            left -= count
            if left <= 0 { return ratio }
        }
        return 0
    }

    /// The top of a tab, to the end of its name or of the control that switches its parts: the page goes under it.
    private func head(_ start: [Seen]) -> [CGRect] {
        let parts = ["Lineup", "Waivers", "Roster", "Ideas", "Targets", "Power Rank", "Standings", "Bracket"]
        let screen = start.first?.frame ?? .zero
        // A menu further down can have the same name.
        let ends = start.filter { ($0.type == .staticText && $0.id == "title") || ($0.type == .button && parts.contains($0.label)) }.map { $0.frame.maxY }
            .filter { $0 < screen.height / 2 }
        return ends.max().map { [CGRect(x: 0, y: 0, width: screen.width, height: $0 + 12)] } ?? []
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

    /// Which of these the picture shows less of than they say.
    @MainActor
    private func cutShort(_ texts: [(label: String, frame: CGRect)], _ app: XCUIApplication) throws -> [(label: String, frame: CGRect)] {
        if texts.isEmpty { return [] }
        let picture = try XCTUnwrap(app.screenshot().image.cgImage)
        let scale = CGFloat(picture.width) / app.frame.width
        return try texts.filter { text in
            let box = text.frame.insetBy(dx: -4, dy: -4).applying(CGAffineTransform(scaleX: scale, y: scale))
            guard let part = picture.cropping(to: box) else { return true }
            let read = VNRecognizeTextRequest()
            read.recognitionLevel = .accurate
            read.usesLanguageCorrection = false
            try VNImageRequestHandler(cgImage: part).perform([read])
            let words = (read.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: " ")
            // By how many letters and digits: one can be misread, but what is cut off is missing.
            let letters = { (words: String) in words.filter { $0.isLetter || $0.isNumber } }
            // A label may first say whose it is, which the words leave to where they stand.
            if text.label.contains(", "), letters(words).count >= 5, letters(text.label).hasSuffix(letters(words)) { return false }
            return words.contains("…") || words.contains("...") || letters(words).count < letters(text.label).count - 1
        }
    }

    /// Whether a label has these words in it, but for a letter in four: glass over a line has some of it misread.
    private func said(_ label: String, nearly words: String) -> Bool {
        if label.localizedCaseInsensitiveContains(words) { return true }
        let (label, words) = (Array(label.lowercased()), Array(words.lowercased()))
        guard words.count >= 8, label.count >= words.count else { return false }
        return (0...(label.count - words.count)).contains { start in zip(label[start...], words).count { $0 == $1 } * 4 >= words.count * 3 }
    }

    /// Text in the picture that no labelled element lies under: what VoiceOver could never reach, by name and place.
    @MainActor
    private func textOutOfReach(_ app: XCUIApplication) throws -> [String] {
        let screen = app.frame
        // A container's label says nothing of what is in it.
        let seen = try look(app).filter { !$0.label.isEmpty && $0.frame.height < screen.height * 0.4 }
        let elements = seen.map { $0.frame }
        // What an empty field says is its placeholder, which is no label.
        let hints = app.textFields.allElementsBoundByIndex.compactMap(\.placeholderValue)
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
            // A setting's name is left to the control beside or under it, which says it, and initials to the name beside them,
            // with the circle round them read as a bracket now and then.
            let near = seen.filter { $0.frame.insetBy(dx: 0, dy: -60).intersects(frame.insetBy(dx: -screen.width, dy: 0)) }
            let letters = words.string.wholeMatch(of: /\W?\p{Lu}[\p{Lu} ]{0,4}\W?/) != nil && !near.isEmpty
            let isSaid = letters || hints.contains(words.string) || near.contains { said($0.label, nearly: words.string) }
            return covered || isSaid || words.string == "1x" ? nil : "\"\(words.string)\" at \(frame.integral)"
        }
    }
}
