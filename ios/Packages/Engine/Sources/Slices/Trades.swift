public struct OddsRead: Codable, Equatable, Sendable {
  public var index: Int
  public var label: String
  public var tone: Tone
  public var meter: Double
}

public enum Grade: String, Codable, Sendable, CaseIterable {
  case yes, maybe, no
}

public enum GradeWhy: String, Codable, Sendable, CaseIterable {
  case untouchable, lopsided, dormant, fit
}

public struct DealPlayer: Codable, Equatable, Sendable {
  public var player: PlayerRef
  public var from: TeamID
  public var to: TeamID
  public var perWeek: Figure
  @Nullable public var note: ReasonLine?
}

public struct TradeCard: Codable, Equatable, Sendable {
  /// The deal, however it is found again: `trade` and `grade` take it.
  public var key: String
  public var partner: TeamRef
  public var give: [DealPlayer]
  public var get: [DealPlayer]
  /// FAAB that would even it.
  @Nullable public var faab: Figure?
  public var gain: Figure
  public var theirGain: Figure
  public var better: String
  public var odds: OddsRead
  @Nullable public var graded: Grade?
  public var ruledOut: Bool
  public var reasons: [ReasonLine]
}

public struct TradeIdeasSlice: Codable, Equatable, Sendable {
  /// The trade search: not asked for, still going (the cards are what it has so far), or done.
  public var search: Search
  public var sort: TradeSort
  public var total: Int
  /// No more trades this season, and the last week for one.
  public var closed: Bool
  @Nullable public var deadline: Int?
  public var shapes: [Shape]
  public var partners: [Partner]
  /// One card per set of players from a team; other ways to pay for it are its versions.
  public var cards: [Group]
  /// What your grades changed, in a sentence.
  @Nullable public var lessons: String?

  public enum Search: String, Codable, Sendable, CaseIterable {
    case none, running, done
  }

  public struct Shape: Codable, Equatable, Sendable {
    public var key: String
    public var label: String
    public var count: Int
  }

  public struct Partner: Codable, Equatable, Sendable {
    public var team: TeamRef
    public var count: Int
  }

  public struct Group: Codable, Equatable, Sendable {
    public var key: String
    @Nullable public var tag: String?
    public var versions: [TradeCard]
  }
}

public struct TargetRow: Codable, Equatable, Sendable {
  public var player: PlayerRef
  @Nullable public var team: TeamRef?
  public var add: Figure
  public var ownerCost: Figure
  public var surplus: Figure
  public var value: Figure
  @Nullable public var slot: String?
  @Nullable public var form: ReasonLine?
}

public struct NeedRow: Codable, Equatable, Sendable {
  public var team: TeamRef
  public var lineup: Figure
  public var holes: [Hole]
  @Nullable public var strong: String?
  @Nullable public var supply: PlayerRef?

  public struct Hole: Codable, Equatable, Sendable {
    public var pos: String
    public var pts: Figure
    public var big: Bool
  }
}

public struct TargetsSlice: Codable, Equatable, Sendable {
  public var positions: [String]
  public var topNeed: Double
  public var rows: [TargetRow]
  public var needs: [NeedRow]
  public var news: [News]

  public struct News: Codable, Equatable, Sendable {
    public var player: PlayerRef
    @Nullable public var team: TeamRef?
    public var notes: [ReasonLine]
  }
}

public struct DealSideRow: Codable, Equatable, Sendable {
  public var team: TeamRef
  public var sends: [DealPlayer]
  public var gets: [DealPlayer]
  /// FAAB in, in dollars; negative out.
  public var faab: Int
  public var net: Figure
  public var lineup: Figure
  public var better: String
  public var value: Figure
  public var cuts: [PlayerRef]
  public var problems: [String]
  public var weeks: [Week]
  @Nullable public var odds: OddsRead?
  public var reasons: [ReasonLine]

  public struct Week: Codable, Equatable, Sendable {
    public var week: Int
    public var delta: Figure
  }
}

public struct LeverageRow: Codable, Equatable, Sendable {
  public var mine: Figure
  public var mineTitle: Figure
  public var theirs: Figure
  public var theirsTitle: Figure
}

public struct DealSlice: Codable, Equatable, Sendable {
  public var deal: DealArg
  public var key: String
  /// "2 for 1 with Team X, +3.1 pts/wk", for the accessory, and the same in the pieces a screen sets apart.
  public var summary: String
  public var summaryParts: [String]
  public var active: Bool
  public var valid: Bool
  /// Nothing to price against: no weeks left.
  public var unpriced: Bool
  /// "Better for you", and a caution where the call is close.
  public var word: String
  @Nullable public var caution: String?
  public var net: Figure
  /// Your gain with your own reads counted; nil while they leave it alone.
  @Nullable public var yours: Figure?
  @Nullable public var odds: OddsRead?
  public var sides: [DealSideRow]
  /// The deal's effect on playoff odds; nil until its job has run, or with none to work out.
  @Nullable public var leverage: LeverageRow?
  public var leverageState: WorkState
  @Nullable public var graded: Grade?
  @Nullable public var why: GradeWhy?
  /// Whom they won't move, when that is why.
  @Nullable public var whyPlayer: PlayerID?
  /// Reasons that go with "no way", as the web words them.
  public var whys: [Reason]

  public struct Reason: Codable, Equatable, Sendable {
    public var key: GradeWhy
    public var label: String
    @Nullable public var player: PlayerID?
  }
}

public struct DealRosterSlice: Codable, Equatable, Sendable {
  public var team: TeamRef
  public var faab: Figure
  public var rows: [Row]

  public struct Row: Codable, Equatable, Sendable {
    public var player: PlayerRef
    public var inDeal: Bool
    public var slot: String
    public var week: Figure
    public var perWeek: Figure
    public var value: Figure
    public var toYou: Figure
  }
}

public struct CompareSlice: Codable, Equatable, Sendable {
  public var verdict: String
  /// What the one that adds the most adds a week, when `verdict` says that one does.
  @Nullable public var gain: Figure?
  public var columns: [Column]

  public struct Column: Codable, Equatable, Sendable {
    public var letter: String
    public var deal: DealArg
    public var partners: [TeamRef]
    /// Who you send and who you get.
    public var sends: [PlayerRef]
    public var gets: [PlayerRef]
    /// Out of date: a player has moved, or the money is gone.
    public var out: Bool
    public var lineup: Figure
    @Nullable public var yours: Figure?
    public var weeks: String
    public var playoffs: Figure
    public var ask: Figure
    public var experts: Figure
    @Nullable public var odds: OddsRead?
    public var starters: [Starter]
    public var flags: [ReasonLine]
    /// Which rows this one leads.
    public var best: [Lead]

    public struct Starter: Codable, Equatable, Sendable {
      public var kind: Kind
      public var slot: String
      @Nullable public var player: PlayerRef?

      public enum Kind: String, Codable, Sendable, CaseIterable {
        case `in`, out, bench, filled, hole
      }
    }

    public enum Lead: String, Codable, Sendable, CaseIterable {
      case lineup, yours, weeks, playoffs, ask, consensus, odds
    }
  }
}

/// The deal in a shared link: nil when it can't be opened, and the note says why. With one, the note says who was left out.
public struct OpenTradeSlice: Codable, Equatable, Sendable {
  @Nullable public var deal: DealArg?
  @Nullable public var note: String?
}

/// A trade as whoever it is sent to sees it: only what the deal does for them, or for everyone.
public struct ShareTradeSlice: Codable, Equatable, Sendable {
  /// Whom it is pitched to; nil for the whole league.
  @Nullable public var to: TeamRef?
  /// Whom it could be.
  public var partners: [TeamRef]
  /// "Trade idea for Team X from Team Y", and the trade in a line.
  public var title: String
  public var text: String
  public var league: String
  public var week: Int
  /// The sender's team, when they sign it.
  @Nullable public var from: String?
  @Nullable public var note: String?
  public var sides: [Side]
  public var stats: [Stat]
  /// Their lineup's change, week by week.
  public var weeks: [Week]
  /// Opens the whole trade on the web; nil when it won't go in a link.
  @Nullable public var link: String?

  public struct Side: Codable, Equatable, Sendable {
    /// "Team X gets".
    public var head: String
    @Nullable public var avatar: String?
    /// The one it is pitched to.
    public var focus: Bool
    public var faab: Int
    public var players: [Player]
  }
  public struct Player: Codable, Equatable, Sendable {
    public var player: PlayerRef
    public var perWeek: Figure
    /// "buy low", "sell high".
    @Nullable public var tag: String?
    /// Who sends him, with a third team in it.
    @Nullable public var from: String?
  }
  public struct Stat: Codable, Equatable, Sendable {
    public var label: String
    public var value: String
    @Nullable public var unit: String?
    @Nullable public var sub: String?
    public var tone: Tone
  }
  public struct Week: Codable, Equatable, Sendable {
    public var week: Int
    public var delta: Figure
  }
}
