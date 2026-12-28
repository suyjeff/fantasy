/// A place on the field, as the team that scored sees it.
public struct FieldSpot: Codable, Equatable, Sendable {
  /// Yards from the scoring team's own goal line, 0 to 100; past 100 is the end zone it scored in.
  public var x: Double
  /// Across the field from that team's left, 0 to 1.
  public var y: Double
}

/// A score or a big play by a starter in your matchup.
public struct ScoringPlay: Codable, Equatable, Sendable, Identifiable {
  /// ESPN's id for the play, and a count after it where one play is here more than once: your passer, their catcher.
  public var key: String
  public var side: PlayingNow.Side
  public var kind: Kind
  /// That side's starters in it, most points first.
  public var who: [Who]
  /// What it was worth to that side.
  public var points: Figure
  /// "40-yd TD catch".
  public var what: String
  public var game: Game
  /// "Q2 11:27".
  public var clock: String
  @Nullable public var at: Timestamp?
  /// Where the ball was snapped, or kicked from, and where the play ended: a touchdown ends past 100.
  public var from: FieldSpot
  public var to: FieldSpot

  public var id: String { key }

  /// A touchdown, a field goal, a gain of 20 yards or more, a ball a defense took away, or a safety.
  public enum Kind: String, Codable, Sendable, CaseIterable {
    case td, fg, big, takeaway, safety
  }
  public struct Who: Codable, Equatable, Sendable {
    public var player: PlayerRef
    public var points: Figure
  }
  public struct Game: Codable, Equatable, Sendable {
    public var key: GameID
    /// The scorer's team, and the score after the play with his team first.
    public var team: String
    public var score: String
  }
}

/// The week's scores and big plays by the starters of your matchup, from the games `readPlays` has read.
public struct PlaysSlice: Codable, Equatable, Sendable {
  public var week: Int
  /// Nil when you have no matchup this week.
  @Nullable public var mine: Side?
  @Nullable public var theirs: Side?
  /// Newest first.
  public var plays: [ScoringPlay]
  /// Games with starters that have begun, and whose plays aren't read yet or couldn't be.
  public var waiting: Int

  public struct Side: Codable, Equatable, Sendable {
    public var team: TeamRef
    /// What its plays here add up to.
    public var points: Figure
    /// Touchdowns, field goals and safeties, and the rest.
    public var scores: Int
    public var big: Int
  }
}
