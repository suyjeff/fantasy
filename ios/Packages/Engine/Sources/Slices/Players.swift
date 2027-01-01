public struct PlayerRow: Codable, Equatable, Sendable {
  public var rank: Int
  public var player: PlayerRef
  public var standing: String
  @Nullable public var posRank: String?
  public var value: Figure
  public var perWeek: Figure
  public var war: Figure
  public var ppg: Figure
}

public struct PlayersSlice: Codable, Equatable, Sendable {
  public var basis: PlayersBasis
  public var positions: [String]
  public var total: Int
  public var rows: [PlayerRow]
}

public struct SearchSlice: Codable, Equatable, Sendable {
  public var query: String
  public var players: [PlayerHit]
  public var teams: [TeamHit]
  /// Screens by the web's address for them ("teams/standings"), for the app to map.
  public var pages: [Page]

  public struct PlayerHit: Codable, Equatable, Sendable {
    public var player: PlayerRef
    public var standing: String
  }

  public struct TeamHit: Codable, Equatable, Sendable {
    public var team: TeamRef
    public var record: String
  }

  public struct Page: Codable, Equatable, Sendable {
    public var page: String
    public var label: String
  }
}

public struct PlayerSlice: Codable, Equatable, Sendable {
  public var player: PlayerRef
  public var standing: String
  public var own: Ownership
  @Nullable public var owner: TeamRef?
  public var week: Int
  @Nullable public var score: Score?
  /// Where a game under way is heading.
  @Nullable public var heading: Figure?
  public var proj: Projection
  @Nullable public var game: String?
  @Nullable public var day: String?
  @Nullable public var clock: String?
  public var line: [Stat]
  @Nullable public var status: String?
  public var notes: [ReasonLine]
  public var weeks: [WeekPoints]
  public var value: Figure
  @Nullable public var posRank: String?
  public var perWeek: Figure
  public var ppg: Figure
  public var schedule: [ScheduledGame]
  /// Your read: the seven stops, where it stands, and the projection with it.
  @Nullable public var yours: YourRead?
  public var news: [NewsLine]

  /// A part of a box score. The last can be `Other`, without words.
  public struct Stat: Codable, Equatable, Sendable {
    public var label: String
    public var text: String
    public var pts: Figure
  }

  public struct WeekPoints: Codable, Equatable, Sendable {
    public var week: Int
    @Nullable public var actual: Double?
    @Nullable public var projected: Double?
    @Nullable public var label: String?
  }

  public struct ScheduledGame: Codable, Equatable, Sendable {
    public var week: Int
    public var playoff: Bool
  }

  public struct YourRead: Codable, Equatable, Sendable {
    public var stops: [Stop]
    public var pct: Double
    public var scope: ReadScope
    public var week: Int
    public var proj: Figure

    public struct Stop: Codable, Equatable, Sendable {
      public var pct: Double
      public var label: String
    }
  }
}
