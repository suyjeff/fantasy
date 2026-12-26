import Foundation
import Slices

/// The app's five tabs.
public enum TabName: String, Codable, Hashable, Sendable, CaseIterable {
  case week, team, trades, league, search

  public var title: String { rawValue.prefix(1).uppercased() + rawValue.dropFirst() }
}

/// Anywhere the app can be: a tap, a widget, a notification and a link all come to one of these.
public enum Route: Codable, Hashable, Sendable {
  case tab(TabName)
  case player(PlayerID)
  case team(TeamID)
  case matchup(TeamID, TeamID)
  case game(GameID)
  case settings

  /// The three sizes of thing (plans/ios/PLAN.md, section 10), and a tab, which isn't a tray.
  public enum Kind: Sendable {
    case root
    /// As tall as what it holds.
    case look
    /// Half the screen, or all of it, and scrolls.
    case read
  }
  public var kind: Kind {
    switch self {
    case .tab: .root
    case .player, .game: .look
    case .team, .matchup, .settings: .read
    }
  }

  /// Why there is nothing here: a matchup and a game are this week's, and go with it.
  public var gone: String {
    switch self {
    case .tab, .player, .team, .settings: "Not in this league"
    case .matchup: "Not playing each other this week"
    case .game: "Not one of this week's games"
    }
  }

  /// "player/4034", "matchup/4/8": how a link spells it, and how the UI tests know where they are.
  public var path: String {
    switch self {
    case .tab(let name): name.rawValue
    case .player(let id): "player/\(id)"
    case .team(let id): "team/\(id)"
    case .matchup(let a, let b): "matchup/\(a)/\(b)"
    case .game(let key): "game/\(key)"
    case .settings: "settings"
    }
  }
  public init?(path: String) {
    let parts = path.split(separator: "/", omittingEmptySubsequences: false).map(String.init)
    if parts.contains("") { return nil }
    switch (parts.first, parts.count) {
    case ("player", 2): self = .player(PlayerID(parts[1]))
    case ("team", 2): self = .team(TeamID(parts[1]))
    case ("matchup", 3): self = .matchup(TeamID(parts[1]), TeamID(parts[2]))
    case ("game", 2): self = .game(GameID(parts[1]))
    case ("settings", 1): self = .settings
    case (let name?, 1): if let tab = TabName(rawValue: name) { self = .tab(tab) } else { return nil }
    default: return nil
    }
  }
}

/// Where the app is: a tab, and the trays opened over it, each from the one before. What is on screen is always `shown`.
public struct Trail: Codable, Equatable, Sendable {
  public private(set) var tab: TabName
  public private(set) var trays: [Route] = []

  public init(tab: TabName = .week) { self.tab = tab }

  public var shown: Route { trays.last ?? .tab(tab) }
  /// The tray on screen.
  public var tray: Route? { trays.last }
  /// The leading control goes back, not closes.
  public var goesBack: Bool { trays.count > 1 }

  /// Opens a tray over what is there, or goes to a tab, which closes them.
  public mutating func open(_ route: Route) {
    if case .tab(let name) = route {
      (tab, trays) = (name, [])
    } else if route != trays.last {
      trays.append(route)
    }
  }
  /// To the tray before, or out of the only one.
  public mutating func back() { if !trays.isEmpty { trays.removeLast() } }
  public mutating func close() { trays = [] }
}

/// How tall a tray stands.
public enum TrayHeight: Equatable, Sendable {
  /// As tall as this.
  case fits(Double)
  /// Half the screen, and all of it when pulled up.
  case scrolls

  /// The share of the screen a look may fill before it scrolls instead.
  static let most = 0.6

  public init(_ kind: Route.Kind, content: Double, screen: Double) {
    if kind == .look, content > 0, screen > 0, content <= screen * Self.most { self = .fits(content.rounded(.up)) } else { self = .scrolls }
  }
}
