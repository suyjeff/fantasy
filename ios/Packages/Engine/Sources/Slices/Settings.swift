public struct SettingsSlice: Codable, Equatable, Sendable {
  public var provider: Provider
  public var user: String
  public var league: String
  public var leagueId: LeagueID
  public var season: String
  @Nullable public var team: TeamRef?
  public var leagues: [League]
  public var seasons: [String]
  public var horizon: Horizon
  public var horizons: [HorizonChoice]
  public var playoffWeight: Double
  public var weeksAhead: [Int]
  public var scoring: String
  public var warnings: [String]
  public var reads: [Read]
  public var grades: Int

  public struct League: Codable, Equatable, Sendable, Identifiable {
    public var id: LeagueID
    public var name: String
    public var season: String
    public var current: Bool
  }

  public struct HorizonChoice: Codable, Equatable, Sendable {
    public var key: Horizon
    public var label: String
  }

  public struct Read: Codable, Equatable, Sendable {
    public var player: PlayerRef
    public var read: Figure
    public var scope: ReadScope
    public var week: Int
  }
}

public struct WidgetSlice: Codable, Equatable, Sendable {
  public var league: String
  public var week: Int
  /// When these numbers were worked out.
  public var at: Timestamp
  @Nullable public var matchup: MatchupRow?
  /// Starters who can't score: out, on a bye, or an empty slot.
  public var emptyStarters: [String]
  /// The week's first kickoff, and the next reveal: when to warn and when to say it is in.
  @Nullable public var kickoff: Timestamp?
  @Nullable public var reveal: Hold?
}
