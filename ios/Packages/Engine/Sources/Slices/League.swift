public struct PowerLine: Codable, Equatable, Sendable {
  public var rank: Int
  public var team: TeamRef
  public var record: String
  /// Chance to beat an average team in a week, 0 to 100.
  public var score: Figure
  public var margin: Figure
  @Nullable public var move: Int?
  public var parts: [Part]
  public var rating: Figure
  public var lineup: Figure
  public var gap: Figure
  public var elo: Figure
  public var wins: Figure
  public var playoffs: Figure
  public var title: Figure
  @Nullable public var status: String?

  public struct Part: Codable, Equatable, Sendable {
    public var key: Component
    public var label: String
    public var value: Double
    public var share: Double

    public enum Component: String, Codable, Sendable, CaseIterable {
      case allPlay, points, recent, roster, efficiency
    }
  }
}

/// `hold` with no rows until the week in it has dropped.
public struct PowerSlice: Codable, Equatable, Sendable {
  @Nullable public var hold: Hold?
  @Nullable public var week: Int?
  public var byForecast: [TeamID]
  public var byElo: [TeamID]
  public var rows: [PowerLine]
}

public struct StandingLine: Codable, Equatable, Sendable {
  public var seed: Int
  public var team: TeamRef
  public var record: String
  public var pf: Figure
  public var pa: Figure
  public var allPlay: String
  public var earned: Figure
  public var luck: Figure
  public var streak: String
  public var last5: [GameResult]
  public var playoffs: Figure
  @Nullable public var status: String?
  /// Power rank; nil while it is held.
  @Nullable public var power: Int?
  public var schedule: Figure
}

public struct StandingsSlice: Codable, Equatable, Sendable {
  @Nullable public var hold: Hold?
  public var cut: Int
  public var divisions: Bool
  public var rows: [StandingLine]
}

public struct RaceLine: Codable, Equatable, Sendable {
  public var team: TeamRef
  public var record: String
  @Nullable public var clinch: Clinch?
  public var wins: Figure
  public var playoffs: Figure
  public var bye: Figure
  public var final: Figure
  public var title: Figure
  /// Odds of each seed, first seed first.
  public var seeds: [Double]
  @Nullable public var topSeed: Int?
  @Nullable public var status: String?

  public enum Clinch: String, Codable, Sendable, CaseIterable {
    case `in`, out
  }
}

public struct RaceSlice: Codable, Equatable, Sendable {
  public var phase: Phase
  public var set: Bool
  public var weeksLeft: Int
  public var spots: Int
  @Nullable public var favorite: TeamRef?
  @Nullable public var bubble: TeamRef?
  @Nullable public var head: PlayoffHead?
  public var rows: [RaceLine]
  /// Everyone's odds through the rounds, once the bracket is set or the season has been played out.
  public var rounds: [Round]
  /// The other bracket, by name, and its odds of finishing last or winning it.
  @Nullable public var bowl: Bowl?

  public enum Phase: String, Codable, Sendable, CaseIterable {
    case regular, preview, playoffs, done
  }

  public struct Round: Codable, Equatable, Sendable {
    public var key: String
    public var label: String
    public var odds: [Odds]

    public struct Odds: Codable, Equatable, Sendable {
      public var team: TeamID
      public var p: Figure
    }
  }

  public struct Bowl: Codable, Equatable, Sendable {
    public var name: String
    public var rows: [Row]

    public struct Row: Codable, Equatable, Sendable {
      public var team: TeamRef
      public var p: Figure
    }
  }
}

public struct WhatIfGame: Codable, Equatable, Sendable {
  public var key: MatchupID
  public var week: Int
  public var a: TeamRef
  public var b: TeamRef
  public var pA: Figure
  public var pB: Figure
  @Nullable public var pick: TeamID?
  public var mine: Bool
  @Nullable public var swing: Figure?
  /// Your odds if each side wins.
  @Nullable public var ifA: Figure?
  @Nullable public var ifB: Figure?
}

public struct WhatIfSlice: Codable, Equatable, Sendable {
  public var luck: Luck
  public var picks: [Pick]
  public var games: [WhatIfGame]
  /// The games that matter most to you, by key.
  public var top: [MatchupID]
  public var before: [RaceLine]
  /// The race under these picks; nil until its job has run.
  @Nullable public var after: [RaceLine]?
}

public struct PathsSlice: Codable, Equatable, Sendable {
  public var team: TeamRef
  public var odds: Figure
  public var seed: Figure
  /// Wins that put you in whatever else happens; nil when none does or it isn't known.
  @Nullable public var clinchWins: Int?
  public var clinchExact: Bool
  public var rows: [Record]
  public var rounds: [Round]

  public struct Record: Codable, Equatable, Sendable {
    public var wins: Int
    public var losses: Int
    public var beat: [TeamRef]
    public var lostTo: [TeamRef]
    public var playoffs: Figure
    public var chance: Figure
    @Nullable public var seed: Int?
    public var picks: [Pick]
    @Nullable public var need: Need?

    public struct Need: Codable, Equatable, Sendable {
      public var week: Int
      public var winner: TeamRef
      public var loser: TeamRef
      public var odds: Figure
    }
  }

  public struct Round: Codable, Equatable, Sendable {
    public var name: String
    public var reach: Figure
    public var win: Figure
    public var bye: Bool
    @Nullable public var opponent: TeamRef?
    public var share: Figure
  }
}

public struct BracketSide: Codable, Equatable, Sendable {
  @Nullable public var team: TeamRef?
  @Nullable public var seed: Int?
  @Nullable public var source: String?
  public var points: Figure
  public var win: Figure
  @Nullable public var likely: TeamRef?
}

public struct BracketGame: Codable, Equatable, Sendable, Identifiable {
  public var id: String
  public var label: String
  public var state: State
  @Nullable public var week: Int?
  public var a: BracketSide
  public var b: BracketSide
  @Nullable public var winner: TeamID?
  public var upset: Bool
  public var path: Bool

  public enum State: String, Codable, Sendable, CaseIterable {
    case pending, upcoming, live, final
  }
}

public struct BracketDraw: Codable, Equatable, Sendable {
  public var name: String
  @Nullable public var who: String?
  public var rounds: [Round]
  @Nullable public var champion: TeamRef?

  public struct Round: Codable, Equatable, Sendable {
    public var name: String
    public var weeks: [Int]
    public var games: [BracketGame]
    public var byes: [TeamRef]
  }
}

public struct BracketSlice: Codable, Equatable, Sendable {
  public var projected: Bool
  public var round: Int
  @Nullable public var winners: BracketDraw?
  @Nullable public var losers: BracketDraw?
  public var places: [Place]
}

/// One season of the thousands, played out from here.
public struct PlayedSeasonSlice: Codable, Equatable, Sendable {
  @Nullable public var champion: TeamRef?
  @Nullable public var mine: Mine?
  public var stories: [Story]
  public var standings: [Row]

  public struct Mine: Codable, Equatable, Sendable {
    public var record: String
    public var seed: Int
    public var `in`: Bool
  }
  public struct Story: Codable, Equatable, Sendable {
    public var kind: Kind
    /// "Week 14", "Final".
    public var when: String
    public var a: TeamRef
    @Nullable public var b: TeamRef?
    public var parts: [Part]

    public enum Kind: String, Codable, Sendable, CaseIterable {
      case title, upset, escape, bubble, thriller, rout, streak, slump, you
    }
  }
  public struct Row: Codable, Equatable, Sendable {
    public var team: TeamRef
    public var seed: Int
    public var record: String
    public var `in`: Bool
  }
}

/// What the model does, in order, with its own figures for this league.
public struct MethodSlice: Codable, Equatable, Sendable {
  public var steps: [Step]
  public var trust: [String]

  public struct Step: Codable, Equatable, Sendable {
    public var title: String
    public var text: String
    @Nullable public var figure: String?
  }
}

/// Every champion there is a record of, newest first (`JSEngine.champions`).
public struct ChampionsSlice: Codable, Equatable, Sendable {
  public var titles: [Title]
  public var seeds: [Seed]
  /// "2025 didn’t load": the seasons that aren't here because they couldn't be read. Nil when all were.
  @Nullable public var missed: String?

  public struct Title: Codable, Equatable, Sendable {
    public var season: String
    public var champion: Finalist
    @Nullable public var runnerUp: Finalist?
    /// How many of these are this manager's.
    public var won: Int
  }
  public struct Finalist: Codable, Equatable, Sendable {
    public var name: String
    @Nullable public var avatar: String?
    @Nullable public var seed: Int?
    public var points: Figure
    /// The same manager's team this season, unless they have left.
    @Nullable public var team: TeamRef?
  }
  /// How a seed has done in the title game.
  public struct Seed: Codable, Equatable, Sendable {
    public var seed: Int
    public var won: Int
    public var lost: Int
  }
}

public struct RoundRecapSlice: Codable, Equatable, Sendable {
  public var name: String
  public var weeks: [Int]
  public var done: Bool
  public var games: [BracketGame]
  public var title: [TitleOdds]
  @Nullable public var champion: TeamRef?

  public struct TitleOdds: Codable, Equatable, Sendable {
    public var team: TeamRef
    public var now: Figure
    @Nullable public var was: Figure?
  }
}

public struct RevealTeam: Codable, Equatable, Sendable {
  public var team: TeamRef
  public var rank: Int
  public var before: Int
  public var move: Int
  public var record: String
  @Nullable public var result: GameResult?
  public var score: Figure
  public var scoreBefore: Figure
  public var points: Figure
  public var oppPoints: Figure
  @Nullable public var opponent: TeamRef?
  public var weekRank: Int
  public var expected: Figure
  public var win: Figure
  public var accuracy: Figure
  public var bench: Figure
  public var reasons: [Reason]
  @Nullable public var miss: Mis?
  /// Playoff odds before and after the week; nil until their job has run.
  @Nullable public var oddsBefore: Figure?
  @Nullable public var oddsAfter: Figure?
  /// What the ranking weighed: each part in use, in standard deviations from the league's average.
  public var parts: [PowerLine.Part]

  public struct Reason: Codable, Equatable, Sendable {
    public var tone: Tone
    public var parts: [Part]
  }

  public struct Mis: Codable, Equatable, Sendable {
    public var sat: PlayerRef
    public var started: PlayerRef
    public var satPts: Figure
    public var startedPts: Figure
    public var decisive: Bool
  }
}

public struct RevealSlice: Codable, Equatable, Sendable {
  /// Nil, with a note of why, when the week asked for can't be shown.
  @Nullable public var week: Int?
  @Nullable public var note: String?
  @Nullable public var hold: Hold?
  public var seen: Bool
  public var league: String
  /// Where the week opens on the web.
  @Nullable public var link: String?
  /// The new ranking, first place first.
  public var teams: [RevealTeam]
  /// The ranking before it, as team ids.
  public var from: [TeamID]
  public var oddsState: WorkState
  public var games: [Game]
  public var awards: [Award]
  public var stars: [Star]
  public var leagueAvg: Figure

  public struct Game: Codable, Equatable, Sendable {
    public var a: TeamRef
    public var b: TeamRef
    public var pa: Figure
    public var pb: Figure
    @Nullable public var winner: TeamID?
    public var margin: Figure
    public var pWinner: Figure
  }

  public struct Award: Codable, Equatable, Sendable {
    public var key: String
    public var label: String
    public var value: Figure
    @Nullable public var unit: String?
    @Nullable public var team: TeamRef?
    @Nullable public var player: PlayerRef?
    @Nullable public var note: String?
  }

  public struct Star: Codable, Equatable, Sendable {
    public var pos: String
    public var player: PlayerRef
    public var pts: Figure
    public var team: TeamRef
    public var started: Bool
  }
}

public struct Fact: Codable, Equatable, Sendable {
  public var key: String
  public var label: String
  public var value: Figure
  public var unit: Unit
  public var detail: String
  public var good: Bool
  public var players: [PlayerID]

  public enum Unit: String, Codable, Sendable, CaseIterable {
    /// Points a week.
    case perWeek = "pts/wk"
    case wins, rank
  }
}

public struct TeamSlice: Codable, Equatable, Sendable {
  public var team: TeamRef
  public var record: String
  @Nullable public var seed: Int?
  @Nullable public var hold: Hold?
  /// Nil while the reveal holds it.
  @Nullable public var powerRank: Int?
  public var power: Figure
  public var teams: Int
  public var ppg: Figure
  public var allPlay: String
  public var luck: Figure
  public var streak: String
  public var efficiency: Figure
  public var lineup: Figure
  public var playoffs: Figure
  public var title: Figure
  @Nullable public var status: String?
  public var faab: Figure
  public var moves: Int
  public var trades: Int
  public var dormant: Bool
  @Nullable public var next: NextGame?
  @Nullable public var summary: String?
  public var strengths: [Fact]
  public var weaknesses: [Fact]
  public var roster: [RosterRow]
  public var weeks: [PlayedWeek]
  public var ahead: [WeekAhead]

  public struct RosterRow: Codable, Equatable, Sendable {
    public var player: PlayerRef
    public var slot: String
    public var starting: Bool
    /// This week: a projection until his game is on.
    public var score: Score
    public var perWeek: Figure
    public var value: Figure
    @Nullable public var posRank: String?
    public var named: Bool
  }

  public struct PlayedWeek: Codable, Equatable, Sendable {
    public var week: Int
    @Nullable public var result: GameResult?
    public var pts: Figure
    public var expected: Figure
    @Nullable public var opponent: TeamRef?
    public var oppPts: Figure
  }

  public struct WeekAhead: Codable, Equatable, Sendable {
    public var week: Int
    @Nullable public var opponent: TeamRef?
    public var expected: Figure
    public var win: Figure
  }
}
