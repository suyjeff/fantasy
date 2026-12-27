import Slices

/// What Settings and the league menu say, and what a choice there opens.
public enum SettingsWords {
  public static let title = "Settings"

  // ---------- Which league ----------

  /// A league to go to, or a season.
  public struct Choice: Equatable, Sendable, Identifiable {
    public var id: String
    public var name: String
    public var isOpen: Bool
    public var opens: LoadArg
  }
  /// Your leagues this season; none where there is only the one.
  public static func leagues(_ open: LoadArg, _ slice: SettingsSlice?) -> [Choice] {
    guard let slice, slice.leagues.count > 1 else { return [] }
    let now = open.leagueId ?? slice.leagueId
    return slice.leagues.map { league in
      var opens = open
      opens.leagueId = league.id
      return Choice(id: league.id.rawValue, name: league.name, isOpen: league.id == now, opens: opens)
    }
  }
  /// This season and the two before. This one is named by none, so that the league moves on with it.
  public static func seasons(_ open: LoadArg, _ slice: SettingsSlice?) -> [Choice] {
    guard let slice, let latest = slice.seasons.first else { return [] }
    return slice.seasons.map { season in
      var opens = open
      opens.season = season == latest ? nil : season
      // A Sleeper league has another number each season; which of that season's it opens is the engine's to say.
      if open.provider == .sleeper, opens.season != open.season { opens.leagueId = nil }
      return Choice(id: season, name: season, isOpen: season == open.season ?? latest, opens: opens)
    }
  }
  /// Who the leagues are read for: "@someone", or an ESPN league's number.
  public static func account(_ open: LoadArg) -> (label: String, value: String) {
    open.provider == .espn ? ("ESPN league", open.leagueId?.rawValue ?? "") : ("Sleeper user", "@\(open.username ?? "")")
  }

  // ---------- The forecast ----------

  public static func horizon(_ horizon: Horizon) -> String {
    switch horizon {
    case .nextSix: "The next six regular-season weeks"
    case .regular: "Everything left before the fantasy playoffs"
    case .playoffs: "Everything left, fantasy playoffs included"
    }
  }
  /// "Trades and free agents are valued on weeks 13–17."
  public static func ahead(_ weeks: [Int]) -> String {
    guard let first = weeks.first, let last = weeks.last else { return "The weeks trades and free agents are valued on." }
    return "Trades and free agents are valued on \(first == last ? "week \(first)" : "weeks \(first)–\(last)")."
  }
  /// The playoff weight's stops, and how one reads: "1.5×".
  public static let weights = (most: 3.0, step: 0.5)
  public static func weight(_ weight: Double) -> String { "\(weight == weight.rounded() ? String(Int(weight)) : String(weight))×" }
  public static func spoken(weight: Double) -> String { "\(weight == weight.rounded() ? String(Int(weight)) : String(weight)) times a regular week" }
}

extension LoadArg {
  /// The same league, priced over other weeks.
  public func over(_ horizon: Horizon) -> LoadArg {
    var new = self
    new.horizon = horizon
    return new
  }
  /// The same league, its playoff weeks counting this many times over.
  public func weighing(_ playoffs: Double) -> LoadArg {
    var new = self
    new.playoffWeight = playoffs
    return new
  }
}
