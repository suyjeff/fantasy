import DesignCore
import Foundation
import Testing

/// WCAG contrast over the colours in the asset catalog, read from its own files, against every background iOS can put
/// behind them: 4.5:1 for words, and 7:1 with Increase Contrast.
@Suite struct ContrastTests {
  @Test func everyInkIsInTheCatalog() throws {
    let files = try FileManager.default.contentsOfDirectory(atPath: Catalog.folder.path).filter { $0.hasSuffix(".colorset") }
    #expect(Set(files) == Set(Ink.allCases.map { "\($0.rawValue).colorset" }))
  }

  @Test("Words on a page", arguments: Look.allCases)
  func words(_ look: Look) throws {
    for ink in Self.words {
      let color = try Catalog.color(ink, look)
      for page in look.pages {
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
      for page in look.pages {
        let ratio = color.contrast(with: color.over(page, Wash.opacity))
        #expect(ratio >= 4.5, "\(ink) on its wash in \(look) is \(ratio):1")
      }
    }
  }

  /// Initials stand on the system's faintest fill until a picture lands.
  @Test("Initials where a picture goes", arguments: [Look.light, .dark])
  func initials(_ look: Look) throws {
    let color = try Catalog.color(.detail, look)
    for page in look.pages {
      let ratio = color.contrast(with: RGB(0x76, 0x76, 0x80).over(page, look.isDark ? 0.24 : 0.12))
      #expect(ratio >= 4.5, "\(look) is \(ratio):1")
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
    let letters = look.isDark ? RGB(255, 255, 255) : RGB(0, 0, 0)
    for ink in [Ink.positionQB, .positionRB, .positionWR, .positionTE, .positionDEF] {
      for page in look.pages {
        #expect(try letters.contrast(with: Catalog.color(ink, look).over(page, Wash.position)) >= 7, "\(ink) in \(look)")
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

  /// The system's grouped backgrounds, on a screen and, last, a row in a sheet.
  var pages: [RGB] {
    switch self {
    case .light: [RGB(0xF2, 0xF2, 0xF7), RGB(255, 255, 255)]
    case .dark: [RGB(0, 0, 0), RGB(0x1C, 0x1C, 0x1E), RGB(0x2C, 0x2C, 0x2E)]
    case .lightHigh: [RGB(0xEB, 0xEB, 0xF0), RGB(255, 255, 255)]
    case .darkHigh: [RGB(0, 0, 0), RGB(0x24, 0x24, 0x26), RGB(0x36, 0x36, 0x38)]
    }
  }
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
