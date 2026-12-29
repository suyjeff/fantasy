import Foundation

/// An NFL team's own colour, as in src/data/nfl.ts (src/native/__tests__/teamColors.test.ts compares them), and what it is called.
public enum TeamColor {
  private static let teams: [String: (name: String, hex: UInt32)] = [
    "ARI": ("Arizona", 0x97233F),
    "ATL": ("Atlanta", 0xA71930),
    "BAL": ("Baltimore", 0x241773),
    "BUF": ("Buffalo", 0x00338D),
    "CAR": ("Carolina", 0x0085CA),
    "CHI": ("Chicago", 0xC83803),
    "CIN": ("Cincinnati", 0xFB4F14),
    "CLE": ("Cleveland", 0xFF3C00),
    "DAL": ("Dallas", 0x003594),
    "DEN": ("Denver", 0xFB4F14),
    "DET": ("Detroit", 0x0076B6),
    "GB": ("Green Bay", 0x203731),
    "HOU": ("Houston", 0x03202F),
    "IND": ("Indianapolis", 0x002C5F),
    "JAX": ("Jacksonville", 0x006778),
    "KC": ("Kansas City", 0xE31837),
    "LV": ("Las Vegas", 0xA5ACAF),
    "LAC": ("LA Chargers", 0x0080C6),
    "LAR": ("LA Rams", 0x003594),
    "MIA": ("Miami", 0x008E97),
    "MIN": ("Minnesota", 0x4F2683),
    "NE": ("New England", 0x002244),
    "NO": ("New Orleans", 0xD3BC8D),
    "NYG": ("NY Giants", 0x0B2265),
    "NYJ": ("NY Jets", 0x125740),
    "PHI": ("Philadelphia", 0x004C54),
    "PIT": ("Pittsburgh", 0xFFB612),
    "SF": ("San Francisco", 0xAA0000),
    "SEA": ("Seattle", 0x69BE28),
    "TB": ("Tampa Bay", 0xD50A0A),
    "TEN": ("Tennessee", 0x4B92DB),
    "WAS": ("Washington", 0x5A1414),
  ]
  public static let all = teams.keys.sorted()

  /// "Washington", and what it was given for one it doesn't know.
  public static func name(_ team: String) -> String { teams[team]?.name ?? team }
  public static func of(_ team: String?) -> RGB { RGB(team.flatMap { teams[$0]?.hex } ?? 0x777777) }
  /// Light enough to stand off a dark page, as in OKLCH.
  static let onDark = 0.42
  public static func of(_ team: String?, dark: Bool) -> RGB { dark ? of(team).lifted(to: onDark) : of(team) }

  /// What its logo stands on: a little of its colour on white, or on near black. Its letters are read on it until the logo is in.
  public static func disc(_ team: String?, dark: Bool) -> RGB { dark ? of(team, dark: true).over(RGB(0x232326), 0.34) : of(team).over(.white, 0.13) }
  /// The logo's address, drawn for a light ground or for a dark one. Nil for a team it doesn't know.
  public static func logo(_ team: String?, dark: Bool) -> URL? {
    guard let team, teams[team] != nil else { return nil }
    return URL(string: "https://a.espncdn.com/i/teamlogos/nfl/500\(dark ? "-dark" : "")/\(team == "WAS" ? "wsh" : team.lowercased()).png")
  }

  /// Its home jersey: the cloth, the stripes and the number.
  public struct Jersey: Sendable { public let body, trim, number: RGB }
  private static let jerseys: [String: (UInt32, UInt32, UInt32)] = [
    "ARI": (0x97233F, 0xFFFFFF, 0xFFFFFF),
    "ATL": (0xA71930, 0x111111, 0xFFFFFF),
    "BAL": (0x241773, 0xC9A227, 0xFFFFFF),
    "BUF": (0x00338D, 0xD50A2F, 0xFFFFFF),
    "CAR": (0x0085CA, 0x101820, 0xFFFFFF),
    "CHI": (0x0B162A, 0xE64100, 0xFFFFFF),
    "CIN": (0xFB4F14, 0x111111, 0x111111),
    "CLE": (0x3A1D06, 0xFF3C00, 0xFFFFFF),
    "DAL": (0x003594, 0xC5CDD3, 0xFFFFFF),
    "DEN": (0xFB4F14, 0x0A2343, 0x0A2343),
    "DET": (0x0076B6, 0xC3CACF, 0xFFFFFF),
    "GB": (0x203731, 0xFFB612, 0xFFFFFF),
    "HOU": (0x03202F, 0xC41230, 0xFFFFFF),
    "IND": (0x013369, 0xFFFFFF, 0xFFFFFF),
    "JAX": (0x006778, 0xD7A22A, 0xFFFFFF),
    "KC": (0xE31837, 0xFFB81C, 0xFFFFFF),
    "LV": (0x111111, 0xB7BEC2, 0xD5DADD),
    "LAC": (0x0080C6, 0xFFC20E, 0xFFFFFF),
    "LAR": (0x003594, 0xFFD100, 0xFFD100),
    "MIA": (0x008E97, 0xFC7A2B, 0xFFFFFF),
    "MIN": (0x4F2683, 0xFFC62F, 0xFFFFFF),
    "NE": (0x002244, 0xC60C30, 0xFFFFFF),
    "NO": (0x141414, 0xD3BC8D, 0xD3BC8D),
    "NYG": (0x0B2265, 0xD0193A, 0xFFFFFF),
    "NYJ": (0x125740, 0xFFFFFF, 0xFFFFFF),
    "PHI": (0x004C54, 0xB9C1C4, 0xFFFFFF),
    "PIT": (0x141414, 0xFFB612, 0xFFFFFF),
    "SF": (0xAA0000, 0xD2B46E, 0xFFFFFF),
    "SEA": (0x002244, 0x69BE28, 0xFFFFFF),
    "TB": (0xC70A0A, 0x3B3532, 0xFFFFFF),
    "TEN": (0x4B92DB, 0x0C2340, 0x0C2340),
    "WAS": (0x5A1414, 0xFFB612, 0xFFFFFF),
  ]
  /// Nil for a team it doesn't know.
  public static func jersey(_ team: String) -> Jersey? { jerseys[team].map { Jersey(body: RGB($0), trim: RGB($1), number: RGB($2)) } }

  /// Whichever of black and white can be read on it, white first.
  public static func words(on color: RGB) -> RGB { RGB.white.contrast(with: color) >= 4.5 ? .white : .black }
}

/// A lineup slot's colour, where slots are in a column and are looked for by it. The letters are always there. A slot that takes
/// several positions has none.
public enum PositionColor {
  private static let hues: [String: Double] = ["QB": 350, "RB": 180, "WR": 250, "TE": 55, "K": 305]
  public static func of(_ position: String, dark: Bool) -> (fill: RGB, words: RGB)? {
    hues[position].map { dark ? (.oklch(0.38, 0.08, $0), .oklch(0.92, 0.055, $0)) : (.oklch(0.9, 0.065, $0), .oklch(0.36, 0.12, $0)) }
  }
}

/// A fantasy team without a picture: a colour of its own out of twelve, the same everywhere, with words of the same hue.
public enum CrestColor {
  private static let hues: [Double] = [285, 20, 150, 240, 60, 330, 185, 95, 350, 215, 40, 130]
  private static func hue(_ id: String) -> Double {
    let number = Int(id) ?? id.unicodeScalars.reduce(0) { $0 &+ Int($1.value) }
    return hues[(abs(number) + hues.count - 1) % hues.count]
  }
  public static func of(_ id: String, dark: Bool) -> (fill: RGB, words: RGB) {
    let hue = hue(id)
    return dark ? (.oklch(0.38, 0.08, hue), .oklch(0.92, 0.05, hue)) : (.oklch(0.88, 0.07, hue), .oklch(0.34, 0.1, hue))
  }
  /// The same colour where it is a bar and not a ground, set off from `other`, which it is beside.
  public static func bar(_ id: String, beside other: RGB?) -> RGB {
    let color = RGB.oklch(0.71, 0.13, hue(id))
    return color.moved(toward: .white) { made in other.map { made.contrast(with: $0) >= 1.3 } ?? true }
  }
}
