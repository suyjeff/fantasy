/// The app's own colours, each the name of a colour in Resources/Colors.xcassets. Plain text is the system's. Up and down only ever mean better and worse, always beside a sign or a word.
public enum Ink: String, CaseIterable, Sendable {
  /// Behind everything: a quiet warm grey, or near black.
  case page = "Page"
  /// The sections on it.
  case panel = "Panel"
  /// What a finger works, a button or a filter, and where a picture goes until it lands.
  case fill = "Fill"
  /// The one card a screen opens with, in either appearance: what is on it is drawn as in dark.
  case hero = "Hero"
  /// Something the app worked out for you: pale with dark words of the same hue, or the other way round in dark.
  case insight = "Insight"
  case insightFill = "InsightFill"
  /// The same for something that needs you soon.
  case caution = "Caution"
  case cautionFill = "CautionFill"
  case up = "Up"
  case down = "Down"
  case warn = "Warn"
  /// The middle of the odds words ("Possible"), between amber and green.
  case mid = "Mid"
  /// Second lines, units and labels. The system's own secondary colour is under 4.5:1 on a page.
  case detail = "Detail"
  /// Words on a button filled with the accent.
  case onAccent = "OnAccent"
  case accentBlue = "AccentBlue"
  case accentViolet = "AccentViolet"
  case accentPink = "AccentPink"
  case accentCyan = "AccentCyan"
  case positionQB = "PositionQB"
  case positionRB = "PositionRB"
  case positionWR = "PositionWR"
  case positionTE = "PositionTE"
  case positionDEF = "PositionDEF"
}

/// The colour that marks what can be tapped and what is yours. None is near green, red or amber, which already mean something.
public enum Accent: String, CaseIterable, Sendable {
  case blue, violet, pink, cyan

  public var ink: Ink {
    switch self {
    case .blue: .accentBlue
    case .violet: .accentViolet
    case .pink: .accentPink
    case .cyan: .accentCyan
    }
  }
}

/// How strongly a colour washes what's behind a word.
public enum Wash {
  public static let opacity = 0.12
  public static let position = 0.22
}
