/// The app's icons, each the name of a drawing in Resources/Icons.xcassets (ios/scripts/icons.mjs).
public enum Icon: String, CaseIterable, Sendable {
  case week, team, trades, league, search
  case account, add, alert, back, balance, book, bracket, calendar, check, choose, clock, close, coin, cold, compare, dice, down, edit, even, forward, health, helps, hot, hurts, info, less, news, nobody, note, offline,
    replay, rise, settings, share, slump, stash, stream, strength, swap, timer, trash, trophy, unsure, warning, weakness
  /// What a play was.
  case bigPlay, fieldGoal, safety, touchdown

  /// The five tabs have a filled drawing too, for the one that is open.
  public static let tabs: [Icon] = [.week, .team, .trades, .league, .search]
  /// How far one that weighs more at one side is moved to look centered, as a share of its size: a cup has its bowl at the top, a whistle
  /// at the left.
  public var lean: (x: Double, y: Double) {
    switch self {
    case .league, .trophy: (0, 0.035)
    case .week: (0.025, 0)
    case .team: (0, 0.012)
    default: (0, 0)
    }
  }
  public var name: String { rawValue }
  public var filled: String { Self.tabs.contains(self) ? "\(rawValue)-filled" : rawValue }
}
