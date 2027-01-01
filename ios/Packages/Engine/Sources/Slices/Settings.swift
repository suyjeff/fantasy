public struct SettingsSlice: Codable, Equatable, Sendable {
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
  public var reads: [Read]

  public struct League: Codable, Equatable, Sendable, Identifiable {
    public var id: LeagueID
    public var name: String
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

