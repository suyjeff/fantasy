import DesignCore
import Foundation
import Testing

/// WCAG contrast over every theme, a player's sheet in each NFL team's colours included: 4.5:1 for words, 7:1 with Increase
/// Contrast, and 3:1 for the icon beside them.
@Suite struct ContrastTests {
  static let themes = Theme.choices + TeamColor.all.map(Theme.team)
  static let words: [Ink] = [.up, .down, .warn, .accent, .detail, .faint]

  @Test("Words on a page, a card and a box", arguments: themes)
  func pages(_ theme: Theme) {
    for look in Look.allCases {
      for ground in [Ink.page, .panel, .box] {
        let behind = theme.color(ground, in: look)
        #expect(theme.color(.words, in: look).contrast(with: behind) >= 7, "words on \(ground) in \(look)")
        for ink in Self.words {
          let ratio = theme.color(ink, in: look).contrast(with: behind)
          #expect(ratio >= look.least, "\(ink) on \(ground) in \(look) is \(ratio):1")
        }
      }
    }
  }

  @Test("A drawing is seen on the page, and is quieter than words", arguments: themes)
  func drawings(_ theme: Theme) {
    for look in Look.allCases {
      let page = theme.color(.page, in: look), ratio = theme.color(.drawn, in: look).contrast(with: page)
      #expect(ratio >= (look.isHigh ? 7 : 1.3), "\(ratio):1 in \(look)")
      if !look.isHigh { #expect(ratio < theme.color(.detail, in: look).contrast(with: page) / 1.5) }
    }
  }

  /// Increase Contrast swaps the wash for an outline.
  @Test("Words in a pill", arguments: themes)
  func pills(_ theme: Theme) {
    for look in Look.allCases where !look.isHigh {
      for ink in [Ink.up, .down, .warn, .accent, .words] {
        for ground in [Ink.page, .panel, .box] {
          let color = theme.color(ink, in: look)
          let ratio = color.contrast(with: color.over(theme.color(ground, in: look), Wash.pill))
          #expect(ratio >= 4.5, "\(ink) on its wash on \(ground) in \(look) is \(ratio):1")
        }
      }
    }
  }

  @Test("Words on a fill", arguments: themes)
  func fills(_ theme: Theme) {
    let pairs: [(Ink, Ink)] = [(.onHero, .hero), (.heroDetail, .hero), (.onHero, .heroBox), (.heroDetail, .heroBox), (.onRival, .rival), (.rivalDetail, .rival), (.onRival, .rivalBox), (.rivalDetail, .rivalBox), (.insight, .insightFill), (.gain, .gainFill), (.loss, .lossFill), (.caution, .cautionFill), (.onGold, .gold), (.accent, .accentFill), (.words, .accentFill)]
    for look in Look.allCases {
      for (words, fill) in pairs {
        let ratio = theme.color(words, in: look).contrast(with: theme.color(fill, in: look))
        #expect(ratio >= 4.5, "\(words) on \(fill) in \(look) is \(ratio):1")
      }
    }
  }

  /// A result to pick has your odds on it, 24 points and semibold.
  @Test("A large gain or loss on a button", arguments: themes)
  func largeOnButtons(_ theme: Theme) {
    for look in Look.allCases {
      for ink in [Ink.up, .down] {
        let ratio = theme.color(ink, in: look).contrast(with: theme.color(.accentFill, in: look))
        #expect(ratio >= (look.isHigh ? 4.5 : 3), "\(ink) in \(look) is \(ratio):1")
      }
    }
  }

  /// Where a slider stands is read off its thumb in the dark, and in the light off the end of the part that is filled.
  @Test("A slider on a card", arguments: themes)
  func sliders(_ theme: Theme) {
    for look in Look.allCases {
      let card = theme.color(.panel, in: look)
      let ratio = (look.isDark ? RGB.white.over(card, 0.72) : theme.color(.accent, in: look)).contrast(with: card)
      #expect(ratio >= 3, "\(look) is \(ratio):1")
    }
  }

  /// A card has to stand off its page by itself: there are no lines round them.
  @Test("Cards on a page", arguments: Theme.choices)
  func cards(_ theme: Theme) {
    for look in Look.allCases where !look.isHigh {
      let ratio = theme.color(.panel, in: look).contrast(with: theme.color(.page, in: look))
      #expect(ratio >= 1.15, "\(look) is \(ratio):1")
    }
  }

  /// The two sides of your matchup are the two ends of one bar, so they have to differ to everybody too.
  @Test("Your side beside the other", arguments: Theme.choices)
  func sides(_ theme: Theme) {
    for look in Look.allCases {
      for sight in [{ $0 }, RGB.withoutRed, RGB.withoutGreen] {
        let apart = sight(theme.color(.hero, in: look)).apart(from: sight(theme.color(.rival, in: look)))
        #expect(apart >= 0.12, "\(look): \(apart)")
      }
    }
  }

  /// A dot on the drawn field is found by its fill or by its edge.
  @Test("Dots on the field", arguments: Theme.choices)
  func dots(_ theme: Theme) {
    for (grass, look) in [Grass.mown(theme).0, Grass.mown(theme).1].flatMap({ grass in Look.allCases.map { (grass, $0) } }) {
      for ink in [Ink.hero, .rival] {
        let fill = theme.color(ink, in: look), edge = Grass.edge(of: fill)
        #expect(edge.contrast(with: grass) >= 3, "\(look), \(ink) on the grass: \(edge.contrast(with: grass))")
        #expect(edge.contrast(with: fill) >= 3, "\(look), \(ink) with a play on it: \(edge.contrast(with: fill))")
      }
    }
  }
  @Test("The field's numbers and path", arguments: Theme.choices)
  func theFieldsNumbersAndPath(_ theme: Theme) {
    for grass in [Grass.mown(theme).0, Grass.mown(theme).1] {
      #expect(RGB.white.contrast(with: grass) >= 4.5)
      #expect(Grass.picked.contrast(with: grass) >= 3)
    }
  }

  /// Numbers are large.
  @Test func numbersOnAJersey() {
    for team in TeamColor.all {
      guard let jersey = TeamColor.jersey(team) else { Issue.record("\(team) has no jersey"); continue }
      #expect(jersey.number.contrast(with: jersey.body) >= 3, "\(team)")
      #expect(jersey.trim.contrast(with: jersey.body) >= 1.3, "\(team)’s stripes")
    }
  }

  @Test func initialsOnATeamsColor() {
    for dark in [false, true] {
      for team in TeamColor.all {
        let color = TeamColor.of(team, dark: dark)
        #expect(TeamColor.words(on: color).contrast(with: color) >= 4.5, "\(team)")
      }
      for id in 1...12 {
        let crest = CrestColor.of("\(id)", dark: dark)
        #expect(crest.words.contrast(with: crest.fill) >= 4.5, "\(id)")
      }
    }
  }

  /// Better and worse have to differ to somebody who sees no red or no green, by how light they are or by what hue is left.
  @Test("Better from worse without red or green", arguments: Theme.choices)
  func colorBlind(_ theme: Theme) {
    for look in Look.allCases where !look.isHigh {
      for sight in [RGB.withoutRed, RGB.withoutGreen] {
        let apart = sight(theme.color(.up, in: look)).apart(from: sight(theme.color(.down, in: look)))
        #expect(apart >= 0.12, "\(look): \(apart)")
      }
    }
  }

  @Test func everyIconIsInTheCatalog() throws {
    let files = try FileManager.default.contentsOfDirectory(atPath: resources.appending(path: "Icons.xcassets").path).filter { $0.hasSuffix(".imageset") }
    #expect(Set(files) == Set(Icon.allCases.flatMap { [$0.name, $0.filled] }.map { "\($0).imageset" }))
  }

  @Test func aPickedThemeIsKeptByName() {
    for theme in Theme.choices { #expect(Theme(named: theme.name) == theme) }
    #expect(Theme(named: "WAS") == nil && Theme(named: nil) == nil)
  }
}

extension Look { var least: Double { isHigh ? 7 : 4.5 } }

extension RGB {
  func apart(from other: RGB) -> Double { hypot(hypot(r - other.r, g - other.g), b - other.b) }

  /// As seen without the long or the medium cones (Machado and others, 2009, in full).
  static let withoutRed: @Sendable (RGB) -> RGB = seen([0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998])
  static let withoutGreen: @Sendable (RGB) -> RGB = seen([0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881])

  private static func seen(_ m: [Double]) -> @Sendable (RGB) -> RGB {
    { c in
      let v = [c.r, c.g, c.b].map { $0 <= 0.04045 ? $0 / 12.92 : pow(($0 + 0.055) / 1.055, 2.4) }
      let out = (0..<3).map { row in
        let part = min(1, max(0, m[row * 3] * v[0] + m[row * 3 + 1] * v[1] + m[row * 3 + 2] * v[2]))
        return part <= 0.0031308 ? 12.92 * part : 1.055 * pow(part, 1 / 2.4) - 0.055
      }
      return RGB(out[0], out[1], out[2])
    }
  }
}

let resources = URL(filePath: #filePath).deletingLastPathComponent().appending(path: "../../Sources/Design/Resources").standardizedFileURL
