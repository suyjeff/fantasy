import Slices

/// What the League tab says: the ranking, the standings and the race. Every figure comes from the slice as it is written there.
public enum LeagueWords {
  // ---------- Power ----------

  /// What teams are ranked by.
  public enum Ranking: String, Sendable, CaseIterable {
    case power, forecast, elo

    public var title: String {
      switch self {
      case .power: "Power"
      case .forecast: "Forecast"
      case .elo: "Elo"
      }
    }
    public var key: String {
      switch self {
      case .power: "Chance to beat an average team in a week"
      case .forecast: "Projected points a week from here"
      case .elo: "Rating from results alone: 1500 is average"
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
  /// "8-6 · Bye".
  public static func detail(_ record: String, _ status: String?) -> String { [record, status].compactMap { $0 }.joined(separator: " · ") }

  // ---------- Standings ----------

  /// The figure beside each team, one at a time.
  public enum Column: String, Sendable, CaseIterable {
    case playoffs, pf, pa, allPlay, luck, power

    public var title: String {
      switch self {
      case .playoffs: "Playoff odds"
      case .pf: "Points for"
      case .pa: "Points against"
      case .allPlay: "All-play"
      case .luck: "Luck"
      case .power: "Power rank"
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

  // ---------- The race ----------

  public enum Odds: String, Sendable, CaseIterable {
    case playoffs, bye, final, title

    public var title: String {
      switch self {
      case .playoffs: "Make the playoffs"
      case .bye: "Earn a bye"
      case .final: "Reach the final"
      case .title: "Win the title"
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
  /// "4 weeks left, 6 spots".
  public static func race(_ slice: RaceSlice) -> String? {
    guard !slice.set, slice.weeksLeft > 0 else { return nil }
    return "\(slice.weeksLeft) \(slice.weeksLeft == 1 ? "week" : "weeks") left, \(slice.spots) spots"
  }
}
