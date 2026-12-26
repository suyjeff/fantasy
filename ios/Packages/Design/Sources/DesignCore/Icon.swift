/// The app's icons, each the name of a drawing in Resources/Icons.xcassets (ios/scripts/icons.mjs).
public enum Icon: String, CaseIterable, Sendable {
  case week, team, trades, league, search
  case account, back, bulb, check, choose, close, down, forward, info, lock, nobody, offline, settings, share, swap, timer, unlock, warning

  /// The five tabs have a filled drawing too, for the one that is open.
  public static let tabs: [Icon] = [.week, .team, .trades, .league, .search]
  public var name: String { rawValue }
  public var filled: String { Self.tabs.contains(self) ? "\(rawValue)-filled" : rawValue }
}
