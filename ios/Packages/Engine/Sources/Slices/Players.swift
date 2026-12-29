public struct PlayerRow: Codable, Equatable, Sendable {
  public var rank: Int
  public var player: PlayerRef
  public var standing: String
  public var own: Ownership
  @Nullable public var posRank: String?
  public var value: Figure
  public var perWeek: Figure
  public var week: Figure
  public var war: Figure
  public var ppg: Figure
  public var games: Int
  public var toYou: Figure
  public var adds: Figure
}

public struct PlayersSlice: Codable, Equatable, Sendable {
  public var basis: PlayersBasis
  public var pos: String
  public var own: OwnFilter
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
    public var value: Figure
  }

  public struct TeamHit: Codable, Equatable, Sendable {
    public var team: TeamRef
    public var record: String
  }

  public struct Page: Codable, Equatable, Sendable {
    public var page: String
    public var label: String
    public var section: String
  }
}

public struct PlayerSlice: Codable, Equatable, Sendable {
  public var player: PlayerRef
  public var meta: String
  @Nullable public var age: Int?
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
  public var play: Figure
  /// One line on him: his first note, or what his numbers say.
  @Nullable public var read: ReasonLine?
  public var notes: [ReasonLine]
  public var weeks: [WeekPoints]
  public var value: Figure
  @Nullable public var posRank: String?
  @Nullable public var expertRank: String?
  public var perWeek: Figure
  public var toYou: Figure
  public var ppg: Figure
  @Nullable public var usage: Usage?
  public var schedule: [ScheduledGame]
  @Nullable public var market: Market?
  /// Your read: the seven stops, where it stands, and the projection with it.
  @Nullable public var yours: YourRead?
  /// What to do about him.
  @Nullable public var action: Action?
  @Nullable public var actionLabel: String?
  public var news: [NewsLine]
  @Nullable public var newsAt: Timestamp?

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

  public struct Usage: Codable, Equatable, Sendable {
    public var snaps: Figure
    public var recentSnaps: Figure
    public var touches: Figure
    public var lastTouches: Figure
  }

  public struct ScheduledGame: Codable, Equatable, Sendable {
    public var week: Int
    @Nullable public var opp: String?
    public var playoff: Bool
  }

  public struct Market: Codable, Equatable, Sendable {
    public var week: Int
    public var pts: Figure
    public var props: [Prop]

    public struct Prop: Codable, Equatable, Sendable {
      public var label: String
      public var line: String
      public var over: String
      public var mean: String
    }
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

  public enum Action: String, Codable, Sendable, CaseIterable {
    case start, claim, keep, trade
  }
}
