/// The app's icons, each the name of a drawing in Resources/Icons.xcassets (ios/scripts/icons.mjs).
public enum Icon: String, CaseIterable, Sendable {
  case week, team, trades, league, search
  case account, alert, back, bulb, check, choose, close, compare, down, edit, forward, info, lock, nobody, offline, replay, settings, share, swap, timer, tip, unlock,
    warning

  /// The five tabs have a filled drawing too, for the one that is open.
  public static let tabs: [Icon] = [.week, .team, .trades, .league, .search]
  public var name: String { rawValue }
  public var filled: String { Self.tabs.contains(self) ? "\(rawValue)-filled" : rawValue }
}
