public struct LineupRow: Codable, Equatable, Sendable {
  public var index: Int
  public var slot: String
  @Nullable public var player: PlayerRef?
  public var score: Score
  @Nullable public var game: String?
  /// Better off the lineup: who takes his slot, and what it gains.
  @Nullable public var swap: Swap?
  /// Has to sit for the best lineup, with no one player taking his slot.
  public var sit: Bool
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
  @Nullable public var game: String?
}

public struct LineupSlice: Codable, Equatable, Sendable {
  public var week: Int
  public var current: Figure
  public var best: Figure
  public var changes: Int
  public var rows: [LineupRow]
  public var bench: [BenchRow]
  /// A start the projections barely separate.
  @Nullable public var closest: Closest?
  /// Your best lineup a week against the league's.
  @Nullable public var rank: Int?
  public var teams: Int

  public struct Closest: Codable, Equatable, Sendable {
    public var start: PlayerRef
    public var bench: PlayerRef
    public var gap: Figure
  }
}

public struct StartSitPlayer: Codable, Equatable, Sendable {
  public var player: PlayerRef
  public var floor: Figure
  public var ceiling: Figure
  public var boom: Figure
  public var bust: Figure
  public var play: Figure
  public var game: String
  @Nullable public var day: String?
  @Nullable public var matchup: ReasonLine?
}

public struct StartSitOption: Codable, Equatable, Sendable {
  public var key: String
  public var players: [PlayerRef]
  public var exp: Figure
  public var top: Figure
}

public struct StartSitSlice: Codable, Equatable, Sendable {
  /// Why these can't be compared.
  @Nullable public var problem: String?
  @Nullable public var pick: String?
  public var points: Figure
  public var odds: Figure
  @Nullable public var why: String?
  @Nullable public var tip: String?
  public var options: [StartSitOption]
  public var players: [StartSitPlayer]
  public var reasons: [ReasonLine]
  /// What would push it to each option.
  public var scenarios: [Scenario]

  public struct Scenario: Codable, Equatable, Sendable {
    public var text: String
  }
}

public struct Bid: Codable, Equatable, Sendable {
  public var bid: Figure
  @Nullable public var note: String?
  public var reasons: [ReasonLine]
}

public struct WaiverMove: Codable, Equatable, Sendable {
  public var kind: Kind
  public var player: PlayerRef
  /// Points a week, or this week's for a stream.
  public var gain: Figure
  public var gainOf: String
  @Nullable public var drop: PlayerRef?
  @Nullable public var bid: Bid?
  public var text: String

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
  public var positions: [String]
  public var total: Int
  public var rows: [FreeAgentRow]
}

public struct StreamLine: Codable, Equatable, Sendable {
  public var player: PlayerRef
  public var proj: Figure
  public var vsMine: Figure
  public var game: String
  @Nullable public var matchup: Difficulty?
  public var reasons: [ReasonLine]
  @Nullable public var pick: Pick?

  public enum Difficulty: String, Codable, Sendable, CaseIterable {
    case easy, avg, tough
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
  public var starting: Bool
  public var week: Projection
  /// Points a week over the weeks ahead, and over a free agent.
  public var perWeek: Figure
  public var value: Figure
  @Nullable public var posRank: String?
  @Nullable public var bye: Int?
  @Nullable public var note: ReasonLine?
  /// Your read on him; nil with none.
  @Nullable public var read: Figure?
  @Nullable public var news: NewsLine?
  /// Flagged with news in the last day.
  public var fresh: Bool
}

public struct RosterSlice: Codable, Equatable, Sendable {
  public var rows: [RosterLine]
  public var strengths: [Fact]
  public var weaknesses: [Fact]
}
