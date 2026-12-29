import Foundation

// What a screen, a job or a call is asked with. A nil is left out, and the engine's own default stands (src/native/index.ts,
// `SCREENS`); a field that isn't optional has none worth having.

public struct NoArg: Codable, Equatable, Sendable {
  public init() {}
}

// ---------- Loading ----------

public struct LoadArg: Codable, Equatable, Sendable {
  public var provider: Provider
  /// Sleeper's username; ESPN leaves it nil.
  public var username: String?
  public var leagueId: LeagueID?
  /// ESPN: your team's number.
  public var teamId: TeamID?
  public var season: String?
  public var horizon: Horizon?
  public var playoffWeight: Double?

  public init(
    provider: Provider = .sleeper, username: String? = nil, leagueId: LeagueID? = nil, teamId: TeamID? = nil,
    season: String? = nil, horizon: Horizon? = nil, playoffWeight: Double? = nil
  ) {
    self.provider = provider
    self.username = username
    self.leagueId = leagueId
    self.teamId = teamId
    self.season = season
    self.horizon = horizon
    self.playoffWeight = playoffWeight
  }
}

/// A round of live replies: ESPN's scoreboard, Sleeper's schedule, its week of stats and the league's matchups. Each is the
/// JSON its server sent, nil for one that failed, and goes in as it is: the stats alone are most of a megabyte.
public struct LiveArg: Equatable, Sendable {
  public var league: LeagueID
  public var week: Int
  public var at: Timestamp
  public var board: Data?
  public var schedule: Data?
  public var stats: Data?
  public var matchups: Data?

  public init(
    league: LeagueID, week: Int, at: Timestamp,
    board: Data? = nil, schedule: Data? = nil, stats: Data? = nil, matchups: Data? = nil
  ) {
    self.league = league
    self.week = week
    self.at = at
    self.board = board
    self.schedule = schedule
    self.stats = stats
    self.matchups = matchups
  }

  /// types.ts `LiveArg`, as JSON.
  public func json() throws -> Data {
    struct Head: Encodable {
      var league: LeagueID
      var week: Int
      var at: Timestamp
    }
    var out = try JSONEncoder().encode(Head(league: league, week: week, at: at))
    out.removeLast()
    for (key, reply) in [("board", board), ("schedule", schedule), ("stats", stats), ("matchups", matchups)] {
      out.append(Data(",\"\(key)\":".utf8))
      out.append(reply ?? Data("null".utf8))
    }
    out.append(Data("}".utf8))
    return out
  }
}

// ---------- What you say ----------

/// Your read on a player: a share on or off his projection, 0 for none.
public struct ReadArg: Codable, Equatable, Sendable {
  public var player: PlayerID
  public var pct: Double
  public var scope: ReadScope

  public init(_ player: PlayerID, pct: Double, scope: ReadScope = .week) {
    self.player = player
    self.pct = pct
    self.scope = scope
  }
}

/// One suggested trade, or one put together by hand with one team.
public struct TradeArg: Codable, Equatable, Sendable {
  public var partner: TeamID
  public var give: [PlayerID]
  public var get: [PlayerID]

  public init(partner: TeamID, give: [PlayerID], get: [PlayerID]) {
    self.partner = partner
    self.give = give
    self.get = get
  }
}

/// Whether they would take a trade, and why not. No grade takes yours back.
public struct GradeArg: Encodable, Equatable, Sendable {
  public var trade: TradeArg
  public var grade: Grade?
  public var why: GradeWhy?
  /// Whom they won't move, when that is why.
  public var player: PlayerID?

  public init(_ trade: TradeArg, _ grade: Grade?, why: GradeWhy? = nil, player: PlayerID? = nil) {
    self.trade = trade
    self.grade = grade
    self.why = why
    self.player = player
  }

  private enum Keys: String, CodingKey { case grade, why, player }
  /// One object, the trade's fields beside the grade's.
  public func encode(to encoder: any Encoder) throws {
    try trade.encode(to: encoder)
    var container = encoder.container(keyedBy: Keys.self)
    try container.encodeIfPresent(grade, forKey: .grade)
    try container.encodeIfPresent(why, forKey: .why)
    try container.encodeIfPresent(player, forKey: .player)
  }
}

// ---------- Screens ----------

public struct MatchupArg: Codable, Equatable, Sendable {
  public var a: TeamID
  public var b: TeamID
  /// One already played, or nil for this one.
  public var week: Int?
  public init(_ a: TeamID, _ b: TeamID, week: Int? = nil) { (self.a, self.b, self.week) = (a, b, week) }
}

public struct PastWeekArg: Codable, Equatable, Sendable {
  public var week: Int
  public init(_ week: Int) { self.week = week }
}

public struct GameArg: Codable, Equatable, Sendable {
  public var key: GameID
  public init(_ key: GameID) { self.key = key }
}

public struct StartSitArg: Codable, Equatable, Sendable {
  public var mode: StartSitMode
  public var players: [PlayerID]?
  public var sets: [[PlayerID]]?
  /// One player against another.
  public init(players: [PlayerID]) { (mode, self.players) = (.players, players) }
  /// Whole sets of them.
  public init(sets: [[PlayerID]]) { (mode, self.sets) = (.combos, sets) }
}

public struct FreeAgentsArg: Codable, Equatable, Sendable {
  public var pos: String?
  public var sort: FreeAgentSort?
  public var query: String?
  public var limit: Int?
  public init(pos: String? = nil, sort: FreeAgentSort? = nil, query: String? = nil, limit: Int? = nil) {
    (self.pos, self.sort, self.query, self.limit) = (pos, sort, query, limit)
  }
}

public struct StreamersArg: Codable, Equatable, Sendable {
  public var pos: String?
  public var week: Int?
  public var limit: Int?
  public init(pos: String? = nil, week: Int? = nil, limit: Int? = nil) { (self.pos, self.week, self.limit) = (pos, week, limit) }
}

public struct PlayerArg: Codable, Equatable, Sendable {
  public var id: PlayerID
  public init(_ id: PlayerID) { self.id = id }
}

public struct TeamArg: Codable, Equatable, Sendable {
  public var id: TeamID
  public init(_ id: TeamID) { self.id = id }
}

public enum TradeShape: String, Codable, Sendable, CaseIterable {
  case any, oneForOne = "one-for-one", consolidate, depth, swap
}

public struct TradeIdeasArg: Codable, Equatable, Sendable {
  public var sort: TradeSort?
  public var shape: TradeShape?
  public var partner: TeamID?
  /// Show the ones you have ruled out too.
  public var ruledOut: Bool?
  /// Deals graded after this stay in the list until you leave it.
  public var since: Timestamp?
  public var limit: Int?
  public init(
    sort: TradeSort? = nil, shape: TradeShape? = nil, partner: TeamID? = nil, ruledOut: Bool? = nil, since: Timestamp? = nil,
    limit: Int? = nil
  ) {
    (self.sort, self.shape, self.partner) = (sort, shape, partner)
    (self.ruledOut, self.since, self.limit) = (ruledOut, since, limit)
  }
}

public struct TargetsArg: Codable, Equatable, Sendable {
  public var limit: Int?
  public init(limit: Int? = nil) { self.limit = limit }
}

/// A deal of any number of teams: who sends whom where, and the FAAB with them.
public struct DealArg: Codable, Equatable, Sendable {
  public struct Move: Codable, Equatable, Sendable {
    public var player: PlayerID
    public var from: TeamID
    public var to: TeamID
    public init(_ player: PlayerID, from: TeamID, to: TeamID) { (self.player, self.from, self.to) = (player, from, to) }
  }
  public struct Payment: Codable, Equatable, Sendable {
    public var from: TeamID
    public var to: TeamID
    public var dollars: Int
    public init(from: TeamID, to: TeamID, dollars: Int) { (self.from, self.to, self.dollars) = (from, to, dollars) }
  }

  public var teams: [TeamID]
  public var moves: [Move]
  public var faab: [Payment]
  public init(teams: [TeamID] = [], moves: [Move] = [], faab: [Payment] = []) {
    (self.teams, self.moves, self.faab) = (teams, moves, faab)
  }
}

public struct PriceArg: Codable, Equatable, Sendable {
  public var deal: DealArg
  public init(_ deal: DealArg) { self.deal = deal }
}

/// One change to a deal.
public struct EditDealArg: Codable, Equatable, Sendable {
  public enum Kind: String, Codable, Sendable, CaseIterable {
    case toggle, send, faab, addTeam, dropTeam, clear
  }
  public private(set) var deal: DealArg
  public private(set) var kind: Kind
  public private(set) var player: PlayerID?
  public private(set) var team: TeamID?
  public private(set) var to: TeamID?
  public private(set) var dollars: Int?

  /// Puts a player in, or takes him out.
  public static func toggle(_ player: PlayerID, in deal: DealArg) -> Self { Self(deal: deal, kind: .toggle, player: player) }
  /// Sends a player in it to another team.
  public static func send(_ player: PlayerID, to: TeamID, in deal: DealArg) -> Self {
    Self(deal: deal, kind: .send, player: player, to: to)
  }
  /// Sets what a team pays, and whom where more than one could get it.
  public static func pay(_ dollars: Int, from team: TeamID, to: TeamID? = nil, in deal: DealArg) -> Self {
    Self(deal: deal, kind: .faab, team: team, to: to, dollars: dollars)
  }
  public static func add(_ team: TeamID, in deal: DealArg) -> Self { Self(deal: deal, kind: .addTeam, team: team) }
  public static func drop(_ team: TeamID, in deal: DealArg) -> Self { Self(deal: deal, kind: .dropTeam, team: team) }
  /// Takes every player and dollar out.
  public static func clear(_ deal: DealArg) -> Self { Self(deal: deal, kind: .clear) }
}

public struct DealRosterArg: Codable, Equatable, Sendable {
  public var deal: DealArg
  public var team: TeamID
  public init(_ team: TeamID, in deal: DealArg) { (self.deal, self.team) = (deal, team) }
}

public struct DealsArg: Codable, Equatable, Sendable {
  public var deals: [DealArg]
  public init(_ deals: [DealArg]) { self.deals = deals }
}

/// The trade in a link, as it was written there.
public struct OpenTradeArg: Codable, Equatable, Sendable {
  public var text: String
  public init(_ text: String) { self.text = text }
}

/// A trade to send: to one team, pitched, or to the league. `sign` puts your team's name on it.
public struct ShareTradeArg: Codable, Equatable, Sendable {
  public var deal: DealArg
  public var to: TeamID?
  public var sign: Bool?
  public var note: String?
  public init(_ deal: DealArg, to: TeamID?, sign: Bool? = nil, note: String? = nil) { (self.deal, self.to, self.sign, self.note) = (deal, to, sign, note) }
}

/// A game called one way.
public struct Pick: Codable, Equatable, Sendable {
  public var key: MatchupID
  public var winner: TeamID
  public init(_ key: MatchupID, winner: TeamID) { (self.key, self.winner) = (key, winner) }
}

public struct WhatIfArg: Codable, Equatable, Sendable {
  public var picks: [Pick]?
  public var luck: Luck?
  public init(picks: [Pick]? = nil, luck: Luck? = nil) { (self.picks, self.luck) = (picks, luck) }
}

/// One season of the thousands, by number, under some picks.
public struct PlaySeasonArg: Codable, Equatable, Sendable {
  public var seed: Int
  public var picks: [Pick]?
  public var luck: Luck?
  public init(seed: Int, under picks: WhatIfArg? = nil) { (self.seed, self.picks, luck) = (seed, picks?.picks, picks?.luck) }
}

public struct PathsArg: Codable, Equatable, Sendable {
  /// Yours when nil.
  public var team: TeamID?
  public init(team: TeamID? = nil) { self.team = team }
}

public struct RoundRecapArg: Codable, Equatable, Sendable {
  /// The latest when nil.
  public var round: Int?
  public init(round: Int? = nil) { self.round = round }
}

public struct RevealArg: Codable, Equatable, Sendable {
  /// The latest that has dropped when nil.
  public var week: Int?
  public init(week: Int? = nil) { self.week = week }
}

public struct PlayersArg: Codable, Equatable, Sendable {
  public enum Sort: String, Codable, Sendable, CaseIterable {
    case value, week, perWeek, war, ppg, adds
  }
  public var basis: PlayersBasis?
  public var pos: String?
  public var own: OwnFilter?
  public var query: String?
  public var sort: Sort?
  public var limit: Int?
  public init(
    basis: PlayersBasis? = nil, pos: String? = nil, own: OwnFilter? = nil, query: String? = nil, sort: Sort? = nil,
    limit: Int? = nil
  ) {
    (self.basis, self.pos, self.own) = (basis, pos, own)
    (self.query, self.sort, self.limit) = (query, sort, limit)
  }
}

public struct SearchArg: Codable, Equatable, Sendable {
  public var query: String
  public init(_ query: String) { self.query = query }
}

// ---------- Jobs ----------

/// Work too long for one call. A job's results show in the screens it names.
public enum Job: Equatable, Sendable {
  /// The season played out: this week's stakes, and everyone's odds round by round.
  case season
  case trades
  case whatIf(WhatIfArg)
  /// How far each game left moves your odds, under these picks.
  case levers(WhatIfArg)
  case paths(PathsArg)
  /// What these deals do to playoff odds.
  case leverage(DealsArg)
  case revealOdds(RevealArg)

  public var kind: JobKind {
    switch self {
    case .season: .season
    case .trades: .trades
    case .whatIf: .whatIf
    case .levers: .levers
    case .paths: .paths
    case .leverage: .leverage
    case .revealOdds: .revealOdds
    }
  }
  public var arg: any Encodable & Sendable {
    switch self {
    case .season, .trades: NoArg()
    case .whatIf(let arg), .levers(let arg): arg
    case .paths(let arg): arg
    case .leverage(let arg): arg
    case .revealOdds(let arg): arg
    }
  }
}
