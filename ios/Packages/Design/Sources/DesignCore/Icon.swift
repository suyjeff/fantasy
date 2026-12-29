/// The app's icons, each the name of a drawing in Resources/Icons.xcassets (ios/scripts/icons.mjs).
public enum Icon: String, CaseIterable, Sendable {
  case week, team, trades, league, search
  case account, add, alert, back, balance, book, bracket, calendar, check, choose, clock, close, coin, compare, dice, down, edit, even, forward, health, helps, hurts, info, less, news, nobody, note, offline,
    replay, rise, settings, share, stash, stream, strength, swap, timer, trash, trophy, unsure, warning, weakness
  /// What a play was.
  case bigPlay, fieldGoal, safety, touchdown

  /// The five tabs have a filled drawing too, for the one that is open.
  public static let tabs: [Icon] = [.week, .team, .trades, .league, .search]
  public var name: String { rawValue }
  public var filled: String { Self.tabs.contains(self) ? "\(rawValue)-filled" : rawValue }
}
