import DesignCore
import Foundation
import Testing

/// WCAG contrast over the colours in the asset catalog, read from its own files, against the page and the sections on it: 4.5:1 for words, and 7:1 with Increase Contrast.
@Suite struct ContrastTests {
  @Test func everyInkIsInTheCatalog() throws {
    let files = try FileManager.default.contentsOfDirectory(atPath: Catalog.folder.path).filter { $0.hasSuffix(".colorset") }
    #expect(Set(files) == Set(Ink.allCases.map { "\($0.rawValue).colorset" }))
  }

  @Test("Words on a page", arguments: Look.allCases)
  func words(_ look: Look) throws {
    for ink in Self.words {
      let color = try Catalog.color(ink, look)
      for page in try look.pages {
        let ratio = color.contrast(with: page)
        #expect(ratio >= look.least, "\(ink) in \(look) is \(ratio):1")
      }
    }
  }

  @Test func everyIconIsInTheCatalog() throws {
    let folder = Catalog.resources.appending(path: "Icons.xcassets")
    let files = try FileManager.default.contentsOfDirectory(atPath: folder.path).filter { $0.hasSuffix(".imageset") }
    #expect(Set(files) == Set(Icon.allCases.flatMap { [$0.name, $0.filled] }.map { "\($0).imageset" }))
  }

  /// Tags, notes and tinted buttons put a word on a wash of its own colour. Increase Contrast swaps the wash for an outline.
  @Test("Words on their own wash", arguments: [Look.light, .dark])
  func washes(_ look: Look) throws {
    for ink in Self.words {
      let color = try Catalog.color(ink, look)
      for page in try look.pages {
        let ratio = color.contrast(with: color.over(page, Wash.opacity))
        #expect(ratio >= 4.5, "\(ink) on its wash in \(look) is \(ratio):1")
      }
    }
  }

  /// The reveal's first and last rows, and a picked winner: figures and small words on a wash of another colour.
  @Test("Words on another's wash", arguments: [Look.light, .dark])
  func mixed(_ look: Look) throws {
    for wash in [Ink.warn, .down] + Accent.allCases.map(\.ink) {
      for ink in [Ink.up, .down, .detail] {
        for page in try look.pages {
          let ratio = try Catalog.color(ink, look).contrast(with: Catalog.color(wash, look).over(page, Wash.opacity))
          #expect(ratio >= 4.5, "\(ink) on \(wash)'s wash in \(look) is \(ratio):1")
        }
      }
    }
  }

  /// Buttons, filters, and initials until a picture lands.
  @Test("Words on the soft fill", arguments: Look.allCases)
  func fills(_ look: Look) throws {
    let fill = try Catalog.color(.fill, look)
    // Small words on it are never the only ones that say something, so Increase Contrast asks no more of them.
    for ink in [Ink.detail, .down] { #expect(try Catalog.color(ink, look).contrast(with: fill) >= 4.5, "\(ink) in \(look)") }
    #expect(look.words.contrast(with: fill) >= look.least, "\(look)")
  }

  /// Words at 4.5:1, and the icon beside them at 3:1.
  @Test("The insight card", arguments: Look.allCases)
  func insights(_ look: Look) throws {
    for (words, icon, fill) in [(Ink.insight, Accent.violet.ink, Ink.insightFill), (.caution, .warn, .cautionFill)] {
      let behind = try Catalog.color(fill, look)
      #expect(try Catalog.color(words, look).contrast(with: behind) >= look.least, "\(words) in \(look)")
      #expect(try Catalog.color(icon, look).contrast(with: behind) >= 3, "\(icon) in \(look)")
    }
  }

  /// A comparison's best figure, and a player who is out on his picture's corner.
  @Test("Words on a filled figure", arguments: Look.allCases)
  func best(_ look: Look) throws {
    for fill in [Ink.up, .down] {
      #expect(try Catalog.color(.onAccent, look).contrast(with: Catalog.color(fill, look)) >= look.least, "\(fill) in \(look)")
    }
  }

  @Test("Words on a filled button", arguments: Look.allCases)
  func filled(_ look: Look) throws {
    let words = try Catalog.color(.onAccent, look)
    for accent in Accent.allCases {
      #expect(try words.contrast(with: Catalog.color(accent.ink, look)) >= look.least, "\(accent) in \(look)")
    }
  }

  @Test("A position's letters on its tint", arguments: Look.allCases)
  func positions(_ look: Look) throws {
    for ink in [Ink.positionQB, .positionRB, .positionWR, .positionTE, .positionDEF] {
      for page in try look.pages {
        #expect(try look.words.contrast(with: Catalog.color(ink, look).over(page, Wash.position)) >= 7, "\(ink) in \(look)")
      }
    }
  }

  static let words: [Ink] = [.up, .down, .warn, .mid, .detail] + Accent.allCases.map(\.ink)
}

enum Look: CaseIterable, Sendable {
  case light, dark, lightHigh, darkHigh

  var isDark: Bool { self == .dark || self == .darkHigh }
  var isHigh: Bool { self == .lightHigh || self == .darkHigh }
  var least: Double { isHigh ? 7 : 4.5 }

  /// The system's own words.
  var words: RGB { isDark ? RGB(255, 255, 255) : RGB(0, 0, 0) }

  /// The page, and a section on it. A sheet has the same two. The deep card is drawn as in dark wherever it is.
  var pages: [RGB] { get throws { try [Ink.page, .panel].map { try Catalog.color($0, self) } + (isDark ? [Catalog.color(.hero, self)] : []) } }
}

struct RGB: Sendable {
  let r, g, b: Double

  init(_ r: Double, _ g: Double, _ b: Double) { (self.r, self.g, self.b) = (r, g, b) }

  func over(_ page: RGB, _ opacity: Double) -> RGB {
    let mix = { (a: Double, b: Double) in a * opacity + b * (1 - opacity) }
    return RGB(mix(r, page.r), mix(g, page.g), mix(b, page.b))
  }

  var luminance: Double {
    let linear = { (v: Double) in v / 255 <= 0.04045 ? v / 255 / 12.92 : pow((v / 255 + 0.055) / 1.055, 2.4) }
    return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
  }

  func contrast(with other: RGB) -> Double {
    let (a, b) = (luminance, other.luminance)
    return (max(a, b) + 0.05) / (min(a, b) + 0.05)
  }
}

enum Catalog {
  static let folder = resources.appending(path: "Colors.xcassets")
  static let resources = URL(filePath: #filePath).deletingLastPathComponent()
    .appending(path: "../../Sources/Design/Resources").standardizedFileURL

  private struct File: Decodable {
    struct Entry: Decodable {
      struct Color: Decodable { let components: [String: String] }
      struct Appearance: Decodable { let appearance, value: String }
      let color: Color
      let appearances: [Appearance]?
    }
    let colors: [Entry]
  }

  static func color(_ ink: Ink, _ look: Look) throws -> RGB {
    let data = try Data(contentsOf: folder.appending(path: "\(ink.rawValue).colorset/Contents.json"))
    let wanted = Set((look.isDark ? ["dark"] : []) + (look.isHigh ? ["high"] : []))
    let entry = try #require(JSONDecoder().decode(File.self, from: data).colors.first { Set(($0.appearances ?? []).map(\.value)) == wanted })
    let part = { (name: String) throws -> Double in
      let hex = try #require(entry.color.components[name])
      return Double(try #require(Int(hex.dropFirst(2), radix: 16)))
    }
    return try RGB(part("red"), part("green"), part("blue"))
  }
}
