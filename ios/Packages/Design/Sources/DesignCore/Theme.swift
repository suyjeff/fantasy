import Foundation
import Synchronization

/// The app's colours as one choice. Better, worse and in doubt look nearly the same in all of them.
public enum Theme: Hashable, Sendable {
  case iris, mauve, neon, pink, moon
  /// A player's sheet, in his NFL team's colours.
  case team(String)

  public static let standard = Theme.iris
  /// Those to pick from.
  public static let choices: [Theme] = [.iris, .mauve, .neon, .pink, .moon]

  public var name: String {
    switch self {
    case .iris: "Iris"
    case .mauve: "Mauve"
    case .pink: "PinkPantheress"
    case .moon: "Rosé Pine Moon"
    case .neon: "Xbox neon"
    case .team(let team): team
    }
  }
  /// One that was picked, by its name, or by what it was called in the first builds.
  public init?(named name: String?) {
    let name = name.map { ["Pink": "PinkPantheress", "Moon": "Rosé Pine Moon", "Neon": "Xbox neon"][$0] ?? $0 }
    guard let theme = Self.choices.first(where: { $0.name == name }) else { return nil }
    self = theme
  }

  public func color(_ ink: Ink, in look: Look) -> RGB { Palette.of(self)[ink, look] }
}

/// What a theme says for itself, light and dark. The rest is worked out from it.
struct Seeds {
  struct Pair<Value> {
    var light: Value
    var dark: Value
    init(_ light: Value, _ dark: Value) { (self.light, self.dark) = (light, dark) }
    init(_ both: Value) { self.init(both, both) }
    subscript(_ look: Look) -> Value { look.isDark ? dark : light }
  }
  var page: Pair<RGB>
  var panel: Pair<RGB>
  var words: Pair<RGB> = Pair(.black, .white)
  var accent: Pair<RGB>
  var hero: Pair<RGB>
  var onHero: Pair<RGB> = Pair(.white)
  /// Nil where nobody plays you: a player's sheet.
  var rival: Pair<RGB>?
  var onRival: Pair<RGB>?

  static func of(_ theme: Theme) -> Seeds {
    func pair(_ light: UInt32, _ dark: UInt32) -> Pair<RGB> { Pair(RGB(light), RGB(dark)) }
    return switch theme {
    case .iris:
      Seeds(page: pair(0xE6E1DA, 0x0E0D0F), panel: pair(0xFFFFFF, 0x242127), accent: pair(0x5B2BE0, 0xC3AEFF), hero: Pair(RGB(0x6A3BF5)),
        rival: Pair(RGB(0x8CCBFF)), onRival: Pair(RGB(0x07253D)))
    case .mauve:
      Seeds(
        page: pair(0xDFD4DE, 0x120D13), panel: pair(0xFDFAFC, 0x261D27), words: pair(0x0C0A0E, 0xFFFFFF), accent: pair(0xC4175C, 0xFF8FB4),
        hero: Pair(RGB(0xF8588F)), onHero: Pair(RGB(0x26000F)), rival: pair(0x4A2A57, 0xD9B8E8), onRival: pair(0xFFE9F3, 0x2A1033))
    case .pink:
      Seeds(
        page: pair(0xFFCBE1, 0x1F0714), panel: pair(0xFFF7FB, 0x3D1229), words: pair(0x5A0B3A, 0xFFE3EF), accent: pair(0xB0176B, 0xFF8FC5),
        hero: Pair(RGB(0xFF8FC5)), onHero: Pair(RGB(0x4A062D)), rival: Pair(RGB(0x8CCBFF)), onRival: Pair(RGB(0x07253D)))
    case .moon:
      Seeds(
        page: pair(0xE9DCD0, 0x1E1C30), panel: pair(0xFFFBF5, 0x322F4C), words: pair(0x3B3560, 0xE0DEF4), accent: pair(0xA83A5B, 0xF08BA6),
        hero: pair(0x3B3560, 0xEB6F92), onHero: pair(0xFFD9E2, 0x1B1930), rival: pair(0xEB6F92, 0x9CCFD8), onRival: pair(0x1B1930, 0x12262B))
    case .neon:
      Seeds(
        page: pair(0xD3E8C8, 0x0A0D0A), panel: pair(0xFBFFF8, 0x10241A), words: pair(0x0B2A12, 0xD6FFDC), accent: pair(0x2B6B00, 0x9BF00B),
        hero: pair(0x0F3317, 0x9BF00B), onHero: pair(0xB4FF3D, 0x0D100D), rival: pair(0x9BE07A, 0xF1FFE9), onRival: pair(0x0A240E, 0x0B2A12))
    case .team(let team): .of(team: team)
    }
  }

  /// The page and its cards are the team's colour thinned out, as far as words on them need.
  private static func of(team: String) -> Seeds {
    let color = TeamColor.of(team), lifted = color.lifted(to: TeamColor.onDark)
    func thinned(_ color: RGB, over back: RGB, _ share: Double, _ passes: @escaping (Double) -> Bool) -> RGB {
      color.over(back, share).moved(toward: back) { passes($0.luminance) }
    }
    return Seeds(
      page: Pair(thinned(color, over: .white, 0.6) { $0 >= 0.74 }, thinned(lifted, over: RGB(0x08080A), 0.5) { $0 <= 0.009 }),
      panel: Pair(.white, thinned(lifted, over: RGB(0x1A191D), 0.5) { $0 <= 0.024 }),
      accent: Pair(color, color.lifted(to: 0.72).over(.white, 0.8)), hero: Pair(color, lifted),
      onHero: Pair(TeamColor.words(on: color), TeamColor.words(on: lifted)))
  }
}

/// A theme's inks in each look, every one moved in lightness until its words can be read: 4.5:1, and 7:1 with Increase Contrast.
struct Palette: Sendable {
  private let inks: [Look: [RGB]]

  subscript(_ ink: Ink, _ look: Look) -> RGB { inks[look]![ink.rawValue] }

  private static let made = Mutex<[Theme: Palette]>([:])
  static func of(_ theme: Theme) -> Palette {
    made.withLock { made in
      if let palette = made[theme] { return palette }
      let palette = Palette(.of(theme))
      made[theme] = palette
      return palette
    }
  }

  init(_ seeds: Seeds) {
    inks = Dictionary(uniqueKeysWithValues: Look.allCases.map { look in
      let inks = Self.inks(seeds, look)
      return (look, Ink.allCases.map { inks[$0]! })
    })
  }

  /// Better, worse and in doubt, wherever a theme moves them from. The green leans blue, for eyes that see it and the red as one hue.
  private static let tones: [(Ink, light: RGB, dark: RGB)] = [
    (.up, RGB(0x00694A), RGB(0x2ECE75)), (.down, RGB(0xAA2828), RGB(0xF69D9D)), (.warn, RGB(0x7E5200), RGB(0xE8AC3C)),
  ]

  private static func inks(_ seeds: Seeds, _ look: Look) -> [Ink: RGB] {
    // A little over what is asked, for the rounding to 256 levels.
    let least = look.isHigh ? 7.05 : 4.55
    let (end, back) = look.isDark ? (RGB.white, RGB.black) : (.black, .white)
    let seed = seeds.accent[look], panel = seeds.panel[look]
    let page = look.isHigh ? look.isDark ? .black : seeds.page.light.over(.black, 0.97) : seeds.page[look]
    let words = look.isHigh ? end : seeds.words[look]
    func reads(_ color: RGB) -> Bool { color.contrast(with: page) >= least && color.contrast(with: panel) >= least }
    // A coloured word also sits on a wash of itself.
    func written(_ from: RGB) -> RGB {
      from.moved(toward: end) { color in
        reads(color) && (look.isHigh || [page, panel].allSatisfy { color.contrast(with: color.over($0, Wash.most)) >= least })
      }
    }
    let accentFill = seed.over(panel, look.isDark ? 0.18 : 0.15)
    let insightFill = seed.over(look.isDark ? panel : .white, look.isDark ? 0.32 : 0.26).moved(toward: back) { end.contrast(with: $0) >= 9 }
    // A colour that a side stands on, moved until its second lines can be read, and a box on it.
    func filled(_ seed: RGB, _ on: RGB) -> (fill: RGB, detail: RGB, box: RGB) {
      let fill = seed.moved(toward: on.luminance > 0.5 ? .black : .white) { on.over($0, Wash.heroDetail).contrast(with: $0) >= least }
      let detail = on.over(fill, Wash.heroDetail)
      // Toward the words, where the second line still reads on it, and otherwise away from them.
      let washed = on.over(fill, Wash.onHero)
      return (fill, detail, detail.contrast(with: washed) >= least ? washed : (on.luminance > 0.5 ? RGB.black : .white).over(fill, Wash.onHero))
    }
    let onHero = seeds.onHero[look], onRival = seeds.onRival?[look] ?? words
    let hero = filled(seeds.hero[look], onHero), rival = filled(seeds.rival?[look] ?? page.over(panel, 0.6), onRival)

    var out: [Ink: RGB] = [
      .page: page, .panel: panel, .box: page.over(panel, 0.6), .words: words, .accent: written(seed).moved(toward: end) { $0.contrast(with: accentFill) >= least },
      .detail: page.over(words, look.isDark ? 0.3 : 0.34).moved(toward: end) { reads($0) && $0.contrast(with: accentFill) >= least },
      .faint: page.over(words, 0.5).moved(toward: end, until: reads),
      .drawn: look.isHigh ? words : seed.over(words, 0.12).over(page, 0.19),
      .hero: hero.fill, .onHero: onHero, .heroDetail: hero.detail, .heroBox: hero.box,
      .rival: rival.fill, .onRival: onRival, .rivalDetail: rival.detail, .rivalBox: rival.box,
      .insight: seed.over(end, 0.5).moved(toward: end) { $0.contrast(with: insightFill) >= 7.05 }, .insightFill: insightFill,
      .caution: RGB(look.isDark ? look.isHigh ? 0xFFEBC4 : 0xFFE2A3 : look.isHigh ? 0x2E1D00 : 0x3D2700), .cautionFill: RGB(look.isDark ? 0x4A3510 : 0xFFD35C),
      .gold: RGB(0xFFC73A), .onGold: RGB(0x3A2500), .trophy: RGB(look.isDark ? 0xFFC73A : look.isHigh ? 0x7E5200 : 0xB87E00),
    ]
    for (ink, fill, light, dark) in [(Ink.gain, Ink.gainFill, RGB(0x2ECE75), RGB(0x2ECE75)), (.loss, .lossFill, RGB(0xF2747A), RGB(0xF69D9D))] {
      let behind = (look.isDark ? dark.over(panel, 0.32) : light.over(.white, 0.45)).moved(toward: back) { end.contrast(with: $0) >= 9 }
      out[fill] = behind
      out[ink] = (look.isDark ? dark : light).over(end, 0.5).moved(toward: end) { $0.contrast(with: behind) >= 7.05 }
    }
    for tone in tones { out[tone.0] = written(look.isDark ? tone.dark : tone.light) }
    return out
  }
}

/// How strongly a colour washes what's behind a word.
public enum Wash {
  /// Behind a pill, in its own colour.
  public static let pill = 0.14
  static let most = 0.14
  /// Second lines on your side's colour.
  public static let heroDetail = 0.92
  /// A box on it, or a player's circle.
  public static let onHero = 0.16
}
