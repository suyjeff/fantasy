import Slices

/// What the League tab says: the ranking, the standings and the odds in them. Every figure comes from the slice as it is written there.
public enum LeagueWords {
  // ---------- Power ----------

  /// What teams are ranked by. The power rank's figure is its score.
  public enum Ranking: String, Sendable, CaseIterable {
    case power, forecast, elo

    public var title: String {
      switch self {
      case .power: "Score"
      case .forecast: "Projected Points"
      case .elo: "Elo Rating"
      }
    }
    public var key: String {
      switch self {
      case .power: "Odds to beat an average team"
      case .forecast: "Projected pts/wk"
      case .elo: "Rating from results only, average 1500"
      }
    }
  }
  public struct Ranked: Equatable, Sendable {
    public var place: Int
    public var line: PowerLine
    public var figure: Figure
    /// Places gained since last week, in the power rank alone.
    public var move: Int?
  }
  public static func ranked(_ slice: PowerSlice, by ranking: Ranking) -> [Ranked] {
    func order(_ ids: [TeamID]) -> [PowerLine] { ids.compactMap { id in slice.rows.first { $0.team.id == id } } }
    return switch ranking {
    case .power: slice.rows.map { Ranked(place: $0.rank, line: $0, figure: $0.score, move: $0.move) }
    case .forecast: order(slice.byForecast).enumerated().map { Ranked(place: $0 + 1, line: $1, figure: $1.rating) }
    case .elo: order(slice.byElo).enumerated().map { Ranked(place: $0 + 1, line: $1, figure: $1.elo) }
    }
  }
  /// The rankings there is anything to rank by.
  public static func rankings(_ slice: PowerSlice) -> [Ranking] {
    Ranking.allCases.filter { $0 == .power || !($0 == .forecast ? slice.byForecast : slice.byElo).isEmpty }
  }
  /// "8-6, bye", "8-6, missed playoffs".
  public static func detail(_ record: String, _ status: String?) -> String {
    [record, status.map { self.status($0) }.map { $0.prefix(1).lowercased() + $0.dropFirst() }].compactMap { $0 }.joined(separator: ", ")
  }
  /// How a team stands in the playoffs, in full: "Missed playoffs" for "Missed".
  public static func status(_ status: String) -> String {
    if status.hasPrefix("Out, ") { return "Out in \(["semis": "semifinals", "quarters": "quarterfinals", "final": "the final"][String(status.dropFirst(5))] ?? String(status.dropFirst(5)))" }
    return ["Missed": "Missed playoffs", "Quarters": "Quarterfinals", "Semis": "Semifinals", "Final": "Title game"][status] ?? status
  }
  /// Whether that is as good as it gets or the end of it; nil while there is something to play for.
  public static func isGood(_ status: String) -> Bool? {
    if ["Clinched", "Champion"].contains(status) { return true }
    return ["Missed", "Eliminated"].contains(status) || status.hasPrefix("Out, ") ? false : nil
  }

  /// How far a part of the score is from the league's average, in words.
  public static func standing(_ part: PowerLine.Part) -> String {
    let far = abs(part.value)
    if far < 0.25 { return "Average" }
    return "\(far < 1 ? "" : "far ")\(part.value > 0 ? "above" : "below") average".sentenced
  }
  /// "35% of score".
  public static func share(_ part: PowerLine.Part) -> String { "\(Int((part.share * 100).rounded()))% of score" }

  // ---------- Standings ----------

  /// The figure beside each team, one at a time.
  public enum Column: String, Sendable, CaseIterable {
    case playoffs, pf, pa, allPlay, luck, power

    public var title: String {
      switch self {
      case .playoffs: "Playoff Odds"
      case .pf: "Points Scored"
      case .pa: "Points Allowed"
      case .allPlay: "All-Play Record"
      case .luck: "Luck"
      case .power: "Power Rank"
      }
    }
    /// What needs explaining.
    public var key: String? {
      switch self {
      case .allPlay: "Record against every team, every week"
      case .luck: "Wins above or below what the scoring earned"
      default: nil
      }
    }
    public func figure(_ row: StandingLine) -> String {
      switch self {
      case .playoffs: row.playoffs.text
      case .pf: row.pf.text
      case .pa: row.pa.text
      case .allPlay: row.allPlay
      case .luck: row.luck.text
      case .power: row.power.map { "\($0)" } ?? Figure.none
      }
    }
  }
  /// The columns with something in them: while the reveal holds the ranking, neither it nor the odds are out.
  public static func columns(_ slice: StandingsSlice) -> [Column] {
    Column.allCases.filter { column in slice.rows.contains { !["", Figure.none].contains(column.figure($0)) } }
  }

  /// "won 7", "lost 1": the run a team is on.
  public static func streak(_ streak: String) -> String? {
    guard let last = streak.first, let result = GameResult(rawValue: String(last)), streak.count > 1 else { return nil }
    return "\(result == .win ? "won" : result == .loss ? "lost" : "tied") \(streak.dropFirst())"
  }

  // ---------- The odds ----------

  public enum Odds: String, Sendable, CaseIterable {
    case playoffs, bye, final, title

    public var title: String {
      switch self {
      case .playoffs: "Playoff Odds"
      case .bye: "Bye Odds"
      case .final: "Final Odds"
      case .title: "Title Odds"
      }
    }
    /// What the figure is the odds of, for after it when said: "36% to make the playoffs".
    public var verb: String {
      switch self {
      case .playoffs: "to make the playoffs"
      case .bye: "to earn a bye"
      case .final: "to reach the final"
      case .title: "to win the title"
      }
    }
    public func figure(_ row: RaceLine) -> Figure {
      switch self {
      case .playoffs: row.playoffs
      case .bye: row.bye
      case .final: row.final
      case .title: row.title
      }
    }
  }
  /// The odds still open: once the bracket is set, only the title is.
  public static func odds(_ slice: RaceSlice) -> [Odds] {
    slice.set ? [.title] : Odds.allCases.filter { odds in slice.rows.contains { !odds.figure($0).isNone } }
  }
  /// Whether there are results left to pick, and odds for them to move.
  public static func plays(_ slice: RaceSlice) -> Bool { !slice.set && slice.weeksLeft > 0 && slice.rows.contains { !$0.playoffs.isNone } }
  /// "Pick who wins the last 2 weeks": what there is to do with them.
  public static func scenarios(_ slice: RaceSlice) -> String {
    let weeks = slice.weeksLeft
    return "Pick who wins the \(weeks == 1 ? "last week" : weeks < 5 ? "last \(weeks) weeks" : "\(weeks) weeks left")"
  }

  /// What can stand beside each team in the standings, one at a time: its odds, or a figure of its season.
  public enum Shown: Hashable, Sendable {
    case odds(Odds), column(Column)

    public var title: String {
      switch self {
      case .odds(let odds): odds.title
      case .column(let column): column.title
      }
    }
    public var key: String? { if case .column(let column) = self { column.key } else { nil } }
    /// "to make the playoffs", where a figure needs it said.
    public var verb: String? { if case .odds(let odds) = self { odds.verb } else { nil } }
    public func figure(_ row: StandingLine, _ race: RaceSlice) -> String {
      switch self {
      case .odds(let odds): race.rows.first { $0.team.id == row.team.id }.map { odds.figure($0).text } ?? Figure.none
      case .column(let column): column.figure(row)
      }
    }
  }
  /// The odds that are still open, and then the season's figures.
  public static func shown(_ slice: StandingsSlice, _ race: RaceSlice) -> [Shown] {
    odds(race).map(Shown.odds) + columns(slice).filter { $0 != .playoffs }.map(Shown.column)
  }
}

extension String {
  /// Its first letter as a sentence starts.
  var sentenced: String { prefix(1).uppercased() + dropFirst() }
}
