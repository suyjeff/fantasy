import Foundation
import Slices

/// Picking results on the race. Every figure comes from the slice as it is written there; a change is between two of them.
public enum WhatIfWords {
  /// The same picks with this team winning the game, or left to chance again if it already was.
  public static func toggled(_ arg: WhatIfArg, _ game: MatchupID, winner: TeamID) -> WhatIfArg {
    let picks = arg.picks ?? []
    let others = picks.filter { $0.key != game }
    let on = picks.contains { $0.key == game && $0.winner == winner }
    return WhatIfArg(picks: on ? others : others + [Pick(game, winner: winner)], luck: arg.luck)
  }
  /// You win, or lose, every game you have left. The other picks stand.
  public static func out(_ arg: WhatIfArg, _ games: [WhatIfGame], winning: Bool) -> WhatIfArg {
    let mine = games.filter(\.mine)
    let others = (arg.picks ?? []).filter { pick in !mine.contains { $0.key == pick.key } }
    return WhatIfArg(picks: others + mine.map { Pick($0.key, winner: $0.a.mine == winning ? $0.a.id : $0.b.id) }, luck: arg.luck)
  }
  public static func picked(_ arg: WhatIfArg, _ game: MatchupID) -> TeamID? { arg.picks?.first { $0.key == game }?.winner }
  public static func untouched(_ arg: WhatIfArg) -> Bool { (arg.picks ?? []).isEmpty && (arg.luck ?? .normal) == .normal }

  public static func luck(_ luck: Luck) -> String {
    switch luck {
    case .calm: "Calm"
    case .normal: "Normal"
    case .chaos: "Chaos"
    }
  }
  public static func key(_ luck: Luck) -> String {
    switch luck {
    case .calm: "The better team wins more often"
    case .normal: "As measured in this league"
    case .chaos: "Half again as much of it"
    }
  }
  /// "2 results picked", "1 result picked, chaos luck".
  public static func count(_ arg: WhatIfArg) -> String {
    let picks = arg.picks?.count ?? 0
    let results = picks == 0 ? "No results picked" : "\(picks) \(picks == 1 ? "result" : "results") picked"
    return [results, arg.luck.flatMap { $0 == .normal ? nil : "\(luck($0).lowercased()) luck" }].compactMap { $0 }.joined(separator: ", ")
  }

  public struct Row: Equatable, Sendable {
    public var line: RaceLine
    public var figure: Figure
    /// Points gained or lost by the picks, when it is at least one.
    public var change: Int?
  }
  /// The race under the picks, with what they did to each team.
  public static func rows(_ slice: WhatIfSlice, _ odds: LeagueWords.Odds) -> [Row] {
    (slice.after ?? slice.before).map { line in
      let (now, was) = (odds.figure(line), slice.before.first { $0.team.id == line.team.id }.map(odds.figure))
      let change = now.n.flatMap { now in was?.n.map { Int(((now - $0) * 100).rounded()) } }
      return Row(line: line, figure: now, change: slice.after == nil || change == 0 ? nil : change)
    }
  }
  public static func change(_ points: Int) -> String { points > 0 ? "+\(points)" : "−\(-points)" }

  /// The games that move your odds most, first to last.
  public static func top(_ slice: WhatIfSlice) -> [WhatIfGame] { slice.top.compactMap { key in slice.games.first { $0.key == key } } }
  public struct Week: Equatable, Sendable {
    public var week: Int
    public var games: [WhatIfGame]
  }
  public static func weeks(_ slice: WhatIfSlice) -> [Week] {
    Set(slice.games.map(\.week)).sorted().map { week in Week(week: week, games: slice.games.filter { $0.week == week }) }
  }
}

/// The ways a team gets in.
public enum PathWords {
  /// "Win Out", "Win 1 of 2", "Lose Out".
  public static func title(_ row: PathsSlice.Record) -> String {
    row.losses == 0 ? "Win Out" : row.wins == 0 ? "Lose Out" : "Win \(row.wins) of \(row.wins + row.losses)"
  }
  /// "Beat Mono Labels, lose to Dot Grid".
  public static func how(_ row: PathsSlice.Record) -> String {
    let parts = [("beat", row.beat), ("lose to", row.lostTo)].filter { !$0.1.isEmpty }.map { "\($0.0) \(TradeWords.list($0.1.map(\.name)))" }.joined(separator: ", ")
    return parts.prefix(1).uppercased() + parts.dropFirst()
  }
  public static func need(_ row: PathsSlice.Record) -> String? {
    row.need.map { "If \($0.winner.name) beats \($0.loser.name) in week \($0.week): \($0.odds.text)" }
  }
  /// "2 wins get you in, whatever else happens".
  public static func clinch(_ slice: PathsSlice) -> String? {
    guard let wins = slice.clinchWins, wins > 0 else { return nil }
    return "\(wins) \(wins == 1 ? "win" : "wins") \(wins == 1 ? "gets" : "get") \(slice.team.mine ? "you" : "them") in, whatever else happens"
  }
  /// "Likeliest opponent Terse Copy, 38%".
  public static func opponent(_ round: PathsSlice.Round) -> String? {
    round.bye ? "Likely a bye" : round.opponent.map { "Likeliest opponent \($0.name), \(round.share.text)" }
  }
}

public enum BracketWords {
  /// "Week 15", "Weeks 16 and 17".
  public static func weeks(_ round: BracketDraw.Round) -> String? {
    round.weeks.isEmpty ? nil : round.weeks.count == 1 ? "Week \(round.weeks[0])" : "Weeks \(TradeWords.list(round.weeks.map { "\($0)" }))"
  }
  /// Who is on this side, or where they come from: "#4–#5 winner".
  public static func side(_ side: BracketSide) -> String { side.team?.name ?? side.source ?? "To be decided" }
  /// The figure beside it: what it scored, or its chance.
  public static func figure(_ side: BracketSide, in game: BracketGame) -> String? {
    switch game.state {
    case .live, .final: side.points.isNone ? nil : side.points.text
    case .pending, .upcoming: side.win.isNone ? nil : side.win.text
    }
  }
  /// Whether the round is played out, so there is something to look back on.
  public static func isOver(_ round: BracketDraw.Round) -> Bool {
    let games = round.games.filter(\.path)
    return !games.isEmpty && games.allSatisfy { $0.state == .final }
  }

  /// "Dot Grid by 12.4", for a game that is over.
  public static func result(_ game: BracketGame) -> String? {
    guard let winner = game.winner, let team = [game.a.team, game.b.team].compactMap({ $0 }).first(where: { $0.id == winner }) else { return nil }
    guard let a = game.a.points.n, let b = game.b.points.n else { return team.name }
    return a == b ? "\(team.name) after a tie" : "\(team.name) by \(abs(a - b).formatted(.number.precision(.fractionLength(1))))"
  }
  /// How a team's title odds moved over the round, in points, when they did.
  public static func change(_ odds: RoundRecapSlice.TitleOdds) -> Int? {
    guard let now = odds.now.n, let was = odds.was?.n else { return nil }
    let change = Int(((now - was) * 100).rounded())
    return change == 0 ? nil : change
  }
}

public enum ChampionWords {
  /// "#3 seed · over Mono Labels (#1) · 2 titles".
  public static func detail(_ title: ChampionsSlice.Title) -> String {
    let over = title.runnerUp.map { "over \($0.name)" + ($0.seed.map { " (#\($0))" } ?? "") }
    return [title.champion.seed.map { "#\($0) seed" }, over, title.won > 1 ? "\(title.won) titles" : nil].compactMap { $0 }.joined(separator: " · ")
  }
  /// "131.2–118.6".
  public static func score(_ title: ChampionsSlice.Title) -> String? {
    guard let other = title.runnerUp, !title.champion.points.isNone, !other.points.isNone else { return nil }
    return "\(title.champion.points.text)–\(other.points.text)"
  }
  /// "1 title, 2 lost finals".
  public static func record(_ seed: ChampionsSlice.Seed) -> String {
    let lost = seed.lost == 0 ? nil : "\(seed.lost) lost \(seed.lost == 1 ? "final" : "finals")"
    return ["\(seed.won) \(seed.won == 1 ? "title" : "titles")", lost].compactMap { $0 }.joined(separator: ", ")
  }
}

public enum SeasonWords {
  /// "Upset", "Last spot": what a story is.
  public static func kind(_ kind: PlayedSeasonSlice.Story.Kind) -> String {
    switch kind {
    case .title: "Title"
    case .upset: "Upset"
    case .escape: "Escape"
    case .bubble: "Last spot"
    case .thriller: "Thriller"
    case .rout: "Rout"
    case .streak: "Hot streak"
    case .slump: "Slump"
    case .you: "You"
    }
  }
  /// "Week 14, upset": when it was, which the engine writes short, and what it is.
  public static func heading(_ story: PlayedSeasonSlice.Story) -> String {
    let kind = kind(story.kind)
    let when = story.when == "standings" ? nil : story.when.replacing("to wk ", with: "Through week ").replacing("wk ", with: "Week ")
    return when.map { "\($0), \(kind.lowercased())" } ?? kind
  }
  /// What happened on the way: the title and your own season have their own places.
  public static func told(_ slice: PlayedSeasonSlice) -> [PlayedSeasonSlice.Story] { slice.stories.filter { $0.kind != .title && $0.kind != .you } }
  /// "Beat Plex Sans 105.5–49.0", under the champion.
  public static func final(_ slice: PlayedSeasonSlice) -> String? {
    guard let title = slice.stories.first(where: { $0.kind == .title }), let loser = title.b, let score = title.parts.lazy.compactMap({ $0.text.firstMatch(of: /[0-9.]+–[0-9.]+/) }).first else { return nil }
    return "Beat \(loser.name) \(score.output)"
  }

  /// How yours have gone, over the seasons played since the tray opened.
  public struct Tally: Equatable, Sendable {
    public private(set) var seasons = 0
    public private(set) var made = 0
    public private(set) var titles = 0
    public init() {}
    public mutating func add(_ slice: PlayedSeasonSlice) {
      seasons += 1
      if slice.mine?.in == true { made += 1 }
      if slice.champion?.mine == true { titles += 1 }
    }
    /// "You made the playoffs in 3 of 5, and won 1", once there is more than one.
    public var words: String? { seasons > 1 ? "You made the playoffs in \(made) of \(seasons), and won \(titles)" : nil }
  }
}
