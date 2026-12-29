public enum WeekPhase: String, Codable, Sendable, CaseIterable {
  case reveal, before, live, settled, offseason
}

public struct SideScore: Codable, Equatable, Sendable {
  public var team: TeamRef
  public var record: String
  public var score: Score
  /// Where it is heading: the projected final.
  public var expect: Figure
  public var win: Figure
  /// Starters by where their games stand.
  public var final: Int
  public var playing: Int
  public var left: Int
}

public struct MatchupRow: Codable, Equatable, Sendable {
  public var a: SideScore
  public var b: SideScore
  public var started: Bool
  public var over: Bool
  public var close: Bool
  /// "Semifinals" in the playoffs.
  @Nullable public var round: String?
}

public struct MoveLine: Codable, Equatable, Sendable {
  public var key: String
  public var kind: Kind
  @Nullable public var week: Int?
  /// "Add Devin Singletary", and "Cam Skattebo is out".
  public var title: String
  @Nullable public var why: String?
  /// Both as one line: "Cam Skattebo is out. Add Devin Singletary".
  public var brief: String
  /// What it is worth, and what that counts: "wk 13", "per wk", "touches". Nil for news.
  @Nullable public var worth: Figure?
  @Nullable public var worthOf: String?
  public var tone: Tone
  /// Who goes in and who comes out, for the swap or claim it opens.
  @Nullable public var `in`: PlayerRef?
  @Nullable public var out: PlayerRef?
  /// Before kickoff this week (2), before next week (1), or upkeep (0).
  public var urgency: Int

  public enum Kind: String, Codable, Sendable, CaseIterable {
    case start, fill, cover, bye, add, role, news
  }
}

public struct InjuryLine: Codable, Equatable, Sendable {
  public var player: PlayerRef
  public var status: String
  public var play: Figure
  public var starting: Bool
}

public struct GameRow: Codable, Equatable, Sendable {
  public var key: GameID
  public var away: String
  public var home: String
  /// Eastern date, YYYY-MM-DD, and "Sun, Nov 29".
  @Nullable public var date: String?
  public var day: String
  public var state: State
  @Nullable public var clock: String?
  @Nullable public var awayScore: Int?
  @Nullable public var homeScore: Int?
  /// Your starters in it, and your opponent's.
  public var mine: [PlayerRef]
  public var theirs: [PlayerRef]
  /// Win odds it moves in your matchup.
  public var swing: Figure

  public enum State: String, Codable, Sendable, CaseIterable {
    case pre, live, final
  }
}

public struct PlayingNow: Codable, Equatable, Sendable {
  public var player: PlayerRef
  public var slot: String
  public var side: Side
  public var score: Score
  public var expect: Figure
  public var game: String
  @Nullable public var clock: String?
  @Nullable public var line: String?

  public enum Side: String, Codable, Sendable, CaseIterable {
    case mine, theirs
  }
}

public struct RevealCard: Codable, Equatable, Sendable {
  /// The latest week that has dropped, its card's headline facts, and whether you have seen it.
  @Nullable public var week: Int?
  public var seen: Bool
  public var opensItself: Bool
  public var stale: Bool
  @Nullable public var hold: Hold?
}

public struct LastResult: Codable, Equatable, Sendable {
  public var week: Int
  @Nullable public var result: GameResult?
  public var mine: Figure
  public var theirs: Figure
  @Nullable public var opponent: TeamRef?
}

/// One of the weeks already played, as it went for you. The rest is nil with no matchup of yours in it.
public struct PastResult: Codable, Equatable, Sendable, Identifiable {
  public var week: Int
  @Nullable public var result: GameResult?
  public var mine: Figure
  public var theirs: Figure
  @Nullable public var opponent: TeamRef?
  public var id: Int { week }
}

public struct Stake: Codable, Equatable, Sendable {
  public var win: Figure
  public var loss: Figure
  public var now: Figure
  public var label: String
}

public struct PlayoffHead: Codable, Equatable, Sendable {
  public var heading: String
  public var sub: String
  @Nullable public var round: String?
  @Nullable public var opponent: TeamRef?
  /// Yours to beat them this week.
  public var win: Figure
  public var title: Figure
  /// One line where there is no game of yours to show.
  @Nullable public var `where`: String?
}

public struct ChampionHead: Codable, Equatable, Sendable {
  @Nullable public var champion: TeamRef?
  @Nullable public var runnerUp: TeamRef?
  public var places: [Place]
}

public struct WeekSlice: Codable, Equatable, Sendable {
  public var league: String
  public var season: String
  public var week: Int
  public var phase: WeekPhase
  @Nullable public var matchup: MatchupRow?
  /// "Nabers and Mahomes decide it".
  @Nullable public var decidedBy: String?
  /// What a win or a loss does to your playoff odds; nil until the season has been played out, and out of season.
  @Nullable public var stakes: Stake?
  /// Your next games past this week's, three at most.
  public var next: [NextGame]
  @Nullable public var last: LastResult?
  /// The weeks already played, first to last.
  public var past: [PastResult]
  public var reveal: RevealCard
  public var moves: [MoveLine]
  public var injuries: [InjuryLine]
  public var playing: [PlayingNow]
  public var others: [MatchupRow]
  public var games: [GameRow]
  @Nullable public var playoffs: PlayoffHead?
  @Nullable public var champion: ChampionHead?
  /// Keep asking for scores, or wake at this time to.
  public var poll: Bool
  @Nullable public var wake: Timestamp?
  public var warnings: [String]
}

public struct SlotSide: Codable, Equatable, Sendable {
  @Nullable public var player: PlayerRef?
  public var score: Score
  /// His projection, where `score` is not it.
  public var proj: Projection
  @Nullable public var game: String?
  @Nullable public var day: String?
  @Nullable public var clock: String?
  /// "18/27, 245 yd, 2 TD".
  @Nullable public var line: String?
}

/// A week already played.
public struct PastWeekSlice: Codable, Equatable, Sendable {
  public var week: Int
  @Nullable public var result: GameResult?
  public var mine: Figure
  public var theirs: Figure
  @Nullable public var opponent: TeamRef?
  @Nullable public var matchup: MatchupRow?
  /// Yours, in their slots' order.
  public var starters: [SlotSide]
  /// Closest first.
  public var others: [MatchupRow]
}

public struct SlotPair: Codable, Equatable, Sendable {
  public var slot: String
  @Nullable public var a: SlotSide?
  @Nullable public var b: SlotSide?
  public var edge: Figure
}

public struct Decider: Codable, Equatable, Sendable {
  public var player: PlayerRef
  public var team: TeamRef
  public var swing: Figure
  @Nullable public var game: String?
}

public struct WeakSpot: Codable, Equatable, Sendable {
  public var slot: String
  @Nullable public var player: PlayerRef?
  public var text: String
}

public struct MatchupSlice: Codable, Equatable, Sendable {
  public var week: Int
  public var matchup: MatchupRow
  @Nullable public var decidedBy: String?
  @Nullable public var stakesA: Stake?
  @Nullable public var stakesB: Stake?
  public var pairs: [SlotPair]
  public var benchA: [SlotSide]
  public var benchB: [SlotSide]
  public var deciders: [Decider]
  /// Where each side is thin; empty for yours.
  public var thinA: [WeakSpot]
  public var thinB: [WeakSpot]
  /// When each side's starters play.
  public var days: [Day]

  public struct Day: Codable, Equatable, Sendable {
    public var day: String
    public var a: Int
    public var b: Int
  }
}

public struct GameSlice: Codable, Equatable, Sendable {
  public var game: GameRow
  public var networks: [String]
  /// Points each team is expected to score, and by whom: the betting lines or the projections.
  public var awayTotal: Figure
  public var homeTotal: Figure
  @Nullable public var totalFrom: TotalSource?
  /// Every league starter in it, biggest swing first.
  public var players: [Player]

  public enum TotalSource: String, Codable, Sendable, CaseIterable {
    case market, projection
  }

  public struct Player: Codable, Equatable, Sendable {
    public var player: PlayerRef
    @Nullable public var team: TeamRef?
    public var score: Score
    public var low: Figure
    public var high: Figure
    public var swing: Figure
    @Nullable public var line: String?
  }
}
