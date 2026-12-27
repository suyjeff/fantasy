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
  public static func of(_ id: String, dark: Bool) -> (fill: RGB, words: RGB) {
    let number = Int(id) ?? id.unicodeScalars.reduce(0) { $0 &+ Int($1.value) }
    let hue = hues[(abs(number) + hues.count - 1) % hues.count]
    return dark ? (.oklch(0.38, 0.08, hue), .oklch(0.92, 0.05, hue)) : (.oklch(0.88, 0.07, hue), .oklch(0.34, 0.1, hue))
  }
}
