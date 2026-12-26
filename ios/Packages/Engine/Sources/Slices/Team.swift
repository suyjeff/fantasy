public struct LineupRow: Codable, Equatable, Sendable {
  public var index: Int
  public var slot: String
  @Nullable public var player: PlayerRef?
  public var score: Score
  public var proj: Projection
  @Nullable public var game: String?
  /// Better off the lineup: who takes his slot, and what it gains.
  @Nullable public var swap: Swap?
  /// Has to sit for the best lineup, with no one player taking his slot.
  public var sit: Bool
  /// "Thin for a flex": his slot against the league's over the weeks ahead.
  @Nullable public var slotRank: Int?
  public var slotPts: Figure
  public var slotAvg: Figure
  /// Who else could start here, best first, to weigh against him. Empty once his game has started.
  public var against: [PlayerRef]

  public struct Swap: Codable, Equatable, Sendable {
    public var player: PlayerRef
    public var gain: Figure
  }
}

public struct BenchRow: Codable, Equatable, Sendable {
  public var player: PlayerRef
  public var score: Score
  public var proj: Projection
  @Nullable public var game: String?
}

public struct LineupSlice: Codable, Equatable, Sendable {
  public var week: Int
  public var current: Figure
  public var best: Figure
  public var gain: Figure
  public var changes: Int
  public var rows: [LineupRow]
  public var bench: [BenchRow]
  /// A start the projections barely separate.
  @Nullable public var closest: Closest?
  /// Your best lineup a week against the league's.
  @Nullable public var rank: Int?
  public var teams: Int
  public var lineup: Figure
  public var leagueAvg: Figure
  public var drag: Figure
  @Nullable public var hole: String?
  /// One game to play for: a floor or a ceiling, by your odds.
  @Nullable public var elimination: Elimination?

  public struct Closest: Codable, Equatable, Sendable {
    public var start: PlayerRef
    public var bench: PlayerRef
    public var gap: Figure
  }

  public struct Elimination: Codable, Equatable, Sendable {
    public var opponent: TeamRef
    public var win: Figure
    @Nullable public var lean: Lean?
  }
}

public struct StartSitPlayer: Codable, Equatable, Sendable {
  public var player: PlayerRef
  /// Ours for the week, chances of missing it counted, with your read.
  public var exp: Figure
  public var model: Figure
  public var sleeper: Figure
  /// Your read, "+10%"; nil with none.
  @Nullable public var read: Figure?
  public var floor: Figure
  public var median: Figure
  public var ceiling: Figure
  public var boom: Figure
  public var bust: Figure
  public var play: Figure
  public var game: String
  @Nullable public var day: String?
  @Nullable public var matchup: ReasonLine?
  public var teamTotal: Figure
  public var own: String
  public var recent: [RecentWeek]

  public struct RecentWeek: Codable, Equatable, Sendable {
    public var week: Int
    public var pts: Figure
    public var proj: Figure
  }
}

public struct StartSitOption: Codable, Equatable, Sendable {
  public var key: String
  public var players: [PlayerRef]
  public var exp: Figure
  public var top: Figure
  public var win: Figure
  @Nullable public var slot: String?
  public var pushes: [PlayerRef]
  public var lineup: Figure
}

public struct StartSitSlice: Codable, Equatable, Sendable {
  public var week: Int
  public var mode: StartSitMode
  /// Why these can't be compared.
  @Nullable public var problem: String?
  @Nullable public var strength: Strength?
  @Nullable public var pick: String?
  public var headline: String
  public var beats: Figure
  public var points: Figure
  public var odds: Figure
  @Nullable public var why: String?
  @Nullable public var tip: String?
  public var options: [StartSitOption]
  public var players: [StartSitPlayer]
  public var reasons: [ReasonLine]
  /// What would push it to each option.
  public var scenarios: [Scenario]

  public enum Strength: String, Codable, Sendable, CaseIterable {
    case tossUp = "toss-up", lean, start, easy
  }

  public struct Scenario: Codable, Equatable, Sendable {
    public var toward: String
    public var text: String
  }
}

public struct Bid: Codable, Equatable, Sendable {
  public var bid: Figure
  public var low: Int
  public var high: Int
  public var tier: Tier
  public var note: String
  public var reasons: [ReasonLine]

  public enum Tier: String, Codable, Sendable, CaseIterable {
    case priority, solid, depth, stream
  }
}

public struct WaiverMove: Codable, Equatable, Sendable {
  public var key: String
  public var kind: Kind
  public var player: PlayerRef
  /// Points a week, or this week's for a stream.
  public var gain: Figure
  public var gainOf: String
  @Nullable public var drop: PlayerRef?
  @Nullable public var bid: Bid?
  public var text: String
  public var tone: Tone
  public var alts: [PlayerRef]

  public enum Kind: String, Codable, Sendable, CaseIterable {
    case add, stream, stash, handcuff
  }
}

public struct WaiversSlice: Codable, Equatable, Sendable {
  /// What you have to spend; nil in a league with no FAAB.
  @Nullable public var faab: Budget?
  /// Your best add is worth too little to spend on.
  public var hold: Bool
  @Nullable public var note: Note?
  public var moves: [WaiverMove]

  public struct Budget: Codable, Equatable, Sendable {
    public var left: Figure
    public var richer: Int
    public var richest: Figure
  }

  public struct Note: Codable, Equatable, Sendable {
    public var title: String
    public var body: String
  }
}

public struct FreeAgentRow: Codable, Equatable, Sendable {
  public var player: PlayerRef
  public var standing: String
  public var week: Figure
  public var value: Figure
  public var trend: Figure
  public var gain: Figure
  public var bid: Figure
}

public struct FreeAgentsSlice: Codable, Equatable, Sendable {
  public var sort: FreeAgentSort
  public var pos: String
  public var positions: [String]
  public var total: Int
  public var rows: [FreeAgentRow]
}

public struct StreamLine: Codable, Equatable, Sendable {
  public var player: PlayerRef
  public var proj: Figure
  public var boom: Figure
  public var vsMine: Figure
  public var game: String
  @Nullable public var matchup: Difficulty?
  public var ahead: [WeekAhead]
  public var reasons: [ReasonLine]
  @Nullable public var pick: Pick?

  public enum Difficulty: String, Codable, Sendable, CaseIterable {
    case easy, avg, tough
  }

  public struct WeekAhead: Codable, Equatable, Sendable {
    public var week: Int
    public var opp: String
    public var proj: Figure
  }

  public enum Pick: String, Codable, Sendable, CaseIterable {
    case week, upside, hold
  }
}

public struct StreamersSlice: Codable, Equatable, Sendable {
  public var pos: String
  public var positions: [String]
  public var week: Int
  public var weeks: [Int]
  @Nullable public var problem: String?
  @Nullable public var mine: Mine?
  public var rows: [StreamLine]

  public struct Mine: Codable, Equatable, Sendable {
    public var player: PlayerRef
    public var proj: Figure
  }
}

public struct WaiverSlice: Codable, Equatable, Sendable {
  public var player: PlayerRef
  public var standing: String
  public var gain: Figure
  /// The starting slot he would take.
  @Nullable public var slot: String?
  @Nullable public var drop: PlayerRef?
  /// Others you could drop instead, first to go first.
  public var drops: [PlayerRef]
  @Nullable public var bid: Bid?
  public var left: Figure
  public var adds: Figure
  public var rivals: Int
  public var reasons: [ReasonLine]
  /// What to do about him, when he is one of the moves in WaiversSlice.
  @Nullable public var move: WaiverMove?
}

public struct NewsLine: Codable, Equatable, Sendable {
  public var headline: String
  public var text: String
  public var source: String
  public var at: Timestamp
}

public struct RosterLine: Codable, Equatable, Sendable {
  public var player: PlayerRef
  public var slot: String
  public var starting: Bool
  public var week: Projection
  /// Points a week over the weeks ahead, and over a free agent.
  public var perWeek: Figure
  public var value: Figure
  @Nullable public var posRank: String?
  /// Points in each week so far, for the line beside his name.
  public var trend: [Double?]
  @Nullable public var bye: Int?
  public var play: Figure
  @Nullable public var risk: Risk?
  @Nullable public var note: ReasonLine?
  /// Your read on him; nil with none.
  @Nullable public var read: Figure?
  @Nullable public var news: NewsLine?
  /// Flagged with news in the last day.
  public var fresh: Bool

  public enum Risk: String, Codable, Sendable, CaseIterable {
    case low, some
  }
}

public struct RosterSlice: Codable, Equatable, Sendable {
  public var rows: [RosterLine]
  public var strengths: [Fact]
  public var weaknesses: [Fact]
  @Nullable public var summary: String?
}
