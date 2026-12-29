import Foundation
import Slices

/// The app's five tabs.
public enum TabName: String, Codable, Hashable, Sendable, CaseIterable {
  case week, team, trades, league, search

  public var title: String { rawValue.prefix(1).uppercased() + rawValue.dropFirst() }
}

/// One of a tab's pages, which its control switches between.
public enum TabPart: String, Codable, Hashable, Sendable, CaseIterable {
  case lineup, waivers, roster
  case ideas, targets
  case power, standings, playoffs

  public var tab: TabName {
    switch self {
    case .lineup, .waivers, .roster: .team
    case .ideas, .targets: .trades
    case .power, .standings, .playoffs: .league
    }
  }
  public var title: String {
    switch self {
    case .power: "Power Rank"
    // Its path is from when it held all of the playoffs.
    case .playoffs: "Bracket"
    default: rawValue.prefix(1).uppercased() + rawValue.dropFirst()
    }
  }

  /// A tab's, first to last.
  public static func of(_ tab: TabName) -> [TabPart] { allCases.filter { $0.tab == tab } }
}

/// Anywhere the app can be: a tap, a widget, a notification and a link all come to one of these.
public enum Route: Codable, Hashable, Sendable {
  case tab(TabName)
  /// A tab, on this page of it.
  case part(TabPart)
  case player(PlayerID)
  case team(TeamID)
  /// This week's, or that of a week already played.
  case matchup(TeamID, TeamID, week: Int? = nil)
  case game(GameID)
  /// Two to four players for one place, whoever has it now first.
  case startSit([PlayerID])
  /// Claiming him: what he adds, who goes, and what to bid.
  case waiver(PlayerID)
  /// A trade with one team, by `TradeArg.key`.
  case trade(String)
  /// A trade as a picture and a link to send, by the same key.
  case share(String)
  /// The week's scores and big plays in your matchup.
  case plays
  /// The week's NFL games with a starter of either side in them.
  case games
  /// The trades you have set side by side.
  case compare
  /// The playoff bracket.
  case bracket
  /// A round of it once it is played, counted from the first.
  case recap(Int)
  /// One season played out from here.
  case season
  /// What the model does.
  case method
  /// Every champion the league has had.
  case champions
  /// The ways a team gets in, record by record.
  case paths(TeamID)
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
    case .tab, .part: .root
    case .player, .game, .waiver: .look
    case .team, .matchup, .plays, .games, .startSit, .trade, .share, .compare, .bracket, .recap, .champions, .season, .method, .paths, .settings: .read
    }
  }

  /// Why there is nothing here: a matchup and a game are this week's, and go with it.
  public var gone: String {
    switch self {
    case .tab, .part, .player, .team, .startSit, .waiver, .settings, .method: "Not in This League"
    case .trade: "A Player Changed Teams"
    case .share: "No Players in This Trade"
    case .compare: "No Trades to Compare"
    case .bracket: "No Bracket Yet"
    case .season: "No Games Left to Simulate"
    case .champions: "No Champion Yet"
    case .recap: "Round Not Over Yet"
    case .paths: "Regular Season Is Over"
    case .matchup(_, _, .some): "No Matchup That Week"
    case .matchup, .plays: "No Matchup This Week"
    case .game: "Not on This Week’s Schedule"
    case .games: "No NFL Games This Week"
    }
  }

  /// What to do about it, under `gone`, where there is something.
  public var help: String? {
    if case .compare = self { "Open a trade and tap Compare." } else { nil }
  }

  /// "player/4034", "matchup/4/8": how a link spells it, and how the UI tests know where they are.
  public var path: String {
    switch self {
    case .tab(let name): name.rawValue
    case .player(let id): "player/\(id)"
    case .team(let id): "team/\(id)"
    case .matchup(let a, let b, let week): (["matchup", a.rawValue, b.rawValue] + (week.map { ["\($0)"] } ?? [])).joined(separator: "/")
    case .game(let key): "game/\(key)"
    case .part(let part): part.rawValue
    case .startSit(let ids): "startsit/" + ids.map(\.rawValue).joined(separator: "/")
    case .waiver(let id): "waiver/\(id)"
    case .trade(let key): "trade/\(key)"
    case .share(let key): "share/\(key)"
    case .plays: "plays"
    case .games: "games"
    case .compare: "compare"
    case .bracket: "bracket"
    case .season: "season"
    case .method: "method"
    case .champions: "champions"
    case .recap(let round): "recap/\(round)"
    case .paths(let id): "paths/\(id)"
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
    case ("matchup", 4):
      guard let week = Int(parts[3]), week > 0 else { return nil }
      self = .matchup(TeamID(parts[1]), TeamID(parts[2]), week: week)
    case ("game", 2): self = .game(GameID(parts[1]))
    case ("startsit", 3...5): self = .startSit(parts.dropFirst().map { PlayerID($0) })
    case ("waiver", 2): self = .waiver(PlayerID(parts[1]))
    case ("trade", 2):
      if TradeArg(key: parts[1]) == nil { return nil }
      self = .trade(parts[1])
    case ("share", 2):
      if TradeArg(key: parts[1]) == nil { return nil }
      self = .share(parts[1])
    case ("plays", 1): self = .plays
    case ("games", 1): self = .games
    case ("compare", 1): self = .compare
    case ("bracket", 1): self = .bracket
    case ("season", 1): self = .season
    case ("method", 1): self = .method
    case ("champions", 1): self = .champions
    case ("recap", 2):
      guard let round = Int(parts[1]), round >= 0 else { return nil }
      self = .recap(round)
    case ("paths", 2): self = .paths(TeamID(parts[1]))
    case ("settings", 1): self = .settings
    case (let name?, 1):
      if let tab = TabName(rawValue: name) { self = .tab(tab) } else if let part = TabPart(rawValue: name) { self = .part(part) } else { return nil }
    default: return nil
    }
  }
}

/// Where the app is: a tab, and the trays opened over it, each from the one before. What is on screen is always `shown`.
public struct Trail: Codable, Equatable, Sendable {
  public private(set) var tab: TabName
  public private(set) var trays: [Route] = []
  /// The page each tab is on, for those that have been switched.
  private var parts: [TabName: TabPart] = [:]

  public init(tab: TabName = .week) { self.tab = tab }

  public var shown: Route { trays.last ?? .tab(tab) }
  /// The tray on screen.
  public var tray: Route? { trays.last }
  /// The leading control goes back, not closes.
  public var goesBack: Bool { trays.count > 1 }

  /// The page a tab is on: its first until another is picked. Nil for a tab with only one.
  public func part(of tab: TabName) -> TabPart? { parts[tab] ?? TabPart.of(tab).first }

  /// Opens a tray over what is there, or goes to a tab, which closes them.
  public mutating func open(_ route: Route) {
    switch route {
    case .tab(let name): (tab, trays) = (name, [])
    case .part(let part): (tab, trays, parts[part.tab]) = (part.tab, [], part)
    default: if route != trays.last { trays.append(route) }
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
