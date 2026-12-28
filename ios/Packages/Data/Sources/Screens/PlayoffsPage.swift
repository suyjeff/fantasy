import Foundation
import Slices

/// Picking results, and what that does to everyone's odds. Every figure comes from the slice as it is written there; a change is between two of them.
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
    case .normal: "The usual amount in this league"
    case .chaos: "50% more luck than usual"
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
  /// Everyone's odds under the picks, with what they did to each team.
  public static func rows(_ slice: WhatIfSlice, _ odds: LeagueWords.Odds) -> [Row] {
    (slice.after ?? slice.before).map { line in
      let (now, was) = (odds.figure(line), slice.before.first { $0.team.id == line.team.id }.map(odds.figure))
      let change = now.n.flatMap { now in was?.n.map { Int(((now - $0) * 100).rounded()) } }
      return Row(line: line, figure: now, change: slice.after == nil || change == 0 ? nil : change)
    }
  }
  public static func change(_ points: Int) -> String { points > 0 ? "+\(points)" : "−\(-points)" }

  /// "Week 14, your game". Under a title that says the week, whose it is alone.
  public static func when(_ game: WhatIfGame, titled: Bool) -> String? {
    titled ? game.mine ? "Your game" : nil : "Week \(game.week)\(game.mine ? ", your game" : "")"
  }
  /// The games that move your odds most, first to last.
  public static func top(_ slice: WhatIfSlice) -> [WhatIfGame] { slice.top.compactMap { key in slice.games.first { $0.key == key } } }
  public struct Week: Equatable, Sendable {
    /// "Week 13 Games", or "Other Week 13 Games" where some of them are among the key ones.
    public var title: String
    public var games: [WhatIfGame]
  }
  /// The rest, by week. No game is on the page twice.
  public static func weeks(_ slice: WhatIfSlice) -> [Week] {
    Dictionary(grouping: slice.games, by: \.week).sorted { $0.key < $1.key }.compactMap { week, games in
      let rest = games.filter { !slice.top.contains($0.key) }
      return rest.isEmpty ? nil : Week(title: "\(rest.count < games.count ? "Other " : "")Week \(week) Games", games: rest)
    }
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
  /// "Most likely opponent Terse Copy, 38%".
  public static func opponent(_ round: PathsSlice.Round) -> String? {
    round.bye ? "Likely a bye" : round.opponent.map { "Most likely opponent \($0.name), \(round.share.text)" }
  }
}

public enum BracketWords {
  /// "Quarterfinals, week 15", "Semifinals, weeks 16 and 17".
  public static func heading(_ round: BracketDraw.Round) -> String {
    round.weeks.isEmpty ? round.name : "\(round.name), week\(round.weeks.count == 1 ? "" : "s") \(TradeWords.list(round.weeks.map { "\($0)" }))"
  }
  /// A side nobody is on yet is whoever wins a game, or in a losers' bracket loses it.
  public static func open(_ side: BracketSide) -> String { side.source?.hasSuffix("loser") == true ? "Loser" : "Winner" }
  /// The two teams it will be one of, from the round before, once both are known.
  public static func feeders(_ side: BracketSide, _ before: BracketDraw.Round?) -> [TeamRef] {
    guard let source = side.source, let game = before?.games.first(where: { feeds($0, source) }), let a = game.a.team, let b = game.b.team else { return [] }
    return [a, b]
  }
  /// Everyone who can still come to be on a side nobody is on yet, through all the rounds before it.
  public static func reach(_ side: BracketSide, _ before: ArraySlice<BracketDraw.Round>) -> [TeamRef] {
    if let team = side.team { return [team] }
    guard let round = before.last, let source = side.source, let game = round.games.first(where: { feeds($0, source) }) else { return [] }
    return reach(game.a, before.dropLast()) + reach(game.b, before.dropLast())
  }
  /// "Winner of Square Corners and Plex Sans".
  public static func spoken(_ side: BracketSide, _ before: BracketDraw.Round?) -> String {
    let feeders = feeders(side, before)
    return feeders.isEmpty ? open(side) : "\(open(side)) of \(TradeWords.list(feeders.map(\.name)))"
  }
  /// "#4–#5 winner" names a game by its seeds, "game 3 winner" by its number.
  private static func feeds(_ game: BracketGame, _ source: String) -> Bool {
    if let a = game.a.seed, let b = game.b.seed, source.hasPrefix("#\(a)–#\(b) ") || source.hasPrefix("#\(b)–#\(a) ") { return true }
    return game.id.split(separator: ":").last.map { source.hasPrefix("game \($0) ") } ?? false
  }
  /// The figure beside it: what it scored, its odds, or that it has the round before off.
  public static func figure(_ side: BracketSide, in game: BracketGame, after before: BracketDraw.Round? = nil) -> String? {
    let figure = game.state == .live || game.state == .final ? side.points : side.win
    if !figure.isNone { return figure.text }
    return before?.byes.contains { $0.id == side.team?.id } == true ? "Bye" : nil
  }
  /// A round's games on the way to the title, in the two columns they are drawn in. A column's games meet in the next round.
  public static func columns(_ round: BracketDraw.Round) -> [[BracketGame]] {
    let games = round.games.filter(\.path)
    return games.count < 2 ? [games] : inHalves(games)
  }
  private static func inHalves(_ games: [BracketGame]) -> [[BracketGame]] {
    let half = (games.count + 1) / 2
    return [Array(games.prefix(half)), Array(games.dropFirst(half))]
  }
  /// Which column of a round you go on from: the one you are in and haven't lost.
  public static func mine(_ round: BracketDraw.Round) -> Int? {
    columns(round).firstIndex { $0.contains { game in [game.a.team, game.b.team].contains { $0?.mine == true && (game.winner == nil || game.winner == $0?.id) } } }
  }
  /// A round of the champion's, in short.
  public struct Won: Equatable, Sendable {
    /// "Semifinal".
    public var name: String
    /// "+12.6", or "Bye".
    public var result: String
    public var opponent: TeamRef?
  }
  /// How the champion got there, round by round.
  public static func run(_ draw: BracketDraw) -> [Won] {
    guard let champion = draw.champion?.id else { return [] }
    return draw.rounds.compactMap { round in
      let name = round.name.hasSuffix("finals") ? String(round.name.dropLast()) : round.name
      if round.byes.contains(where: { $0.id == champion }) { return Won(name: name, result: "Bye") }
      guard let (won, lost) = round.games.first(where: { $0.path && $0.winner == champion }).flatMap(sides) else { return nil }
      let by = won.points.n.flatMap { a in lost.points.n.map { "+\(abs(a - $0).formatted(.number.precision(.fractionLength(1)).grouping(.never)))" } }
      return Won(name: name, result: by ?? "Won", opponent: lost.team)
    }
  }
  /// "131.2–118.6", the champion's first.
  public static func finalScore(_ draw: BracketDraw) -> String? {
    guard let champion = draw.champion?.id, let (won, lost) = draw.rounds.last?.games.first(where: { $0.path && $0.winner == champion }).flatMap(sides) else { return nil }
    return won.points.isNone || lost.points.isNone ? nil : "\(won.points.text)–\(lost.points.text)"
  }
  private static func sides(_ game: BracketGame) -> (won: BracketSide, lost: BracketSide)? {
    game.winner == nil ? nil : game.a.team?.id == game.winner ? (game.a, game.b) : (game.b, game.a)
  }
  /// The games for third place and below, once somebody is in them.
  public static func placement(_ draw: BracketDraw) -> [BracketGame] {
    draw.rounds.flatMap(\.games).filter { !$0.path && $0.a.team != nil && $0.b.team != nil }
  }
  /// Whether the round is played out, so there is something to look back on.
  public static func isOver(_ round: BracketDraw.Round) -> Bool {
    let games = round.games.filter(\.path)
    return !games.isEmpty && games.allSatisfy { $0.state == .final }
  }

  /// "Dot Grid beat Mono Labels, 131.2 to 118.6", for a game that is over, or who plays and how it stands.
  public static func spoken(_ game: BracketGame) -> String {
    func side(_ side: BracketSide) -> String { [side.team?.name ?? open(side), figure(side, in: game)].compactMap { $0 }.joined(separator: " ") }
    guard let (won, lost) = sides(game) else { return "\(side(game.a)) against \(side(game.b))" }
    return "\(side(won)) beat \(side(lost))"
  }
  /// How a team's title odds moved over the round, in points, when they did.
  public static func change(_ odds: RoundRecapSlice.TitleOdds) -> Int? {
    guard let now = odds.now.n, let was = odds.was?.n else { return nil }
    let change = Int(((now - was) * 100).rounded())
    return change == 0 ? nil : change
  }
}

public enum ChampionWords {
  /// "3rd seed, beat Mono Labels, 2 titles".
  public static func detail(_ title: ChampionsSlice.Title) -> String {
    let beat = title.runnerUp.map { "beat \($0.name)" }
    let line = [title.champion.seed.map { "\(place($0)) seed" }, beat, title.won > 1 ? "\(title.won) titles" : nil].compactMap { $0 }.joined(separator: ", ")
    return line.prefix(1).uppercased() + line.dropFirst()
  }
  private static func place(_ rank: Int) -> String {
    let words = NumberFormatter()
    (words.numberStyle, words.locale) = (.ordinal, Locale(identifier: "en_US"))
    return words.string(from: rank as NSNumber) ?? "\(rank)"
  }
  /// "Beat Mono Labels in the final".
  public static func beat(_ title: ChampionsSlice.Title) -> String? { title.runnerUp.map { "Beat \($0.name) in the final" } }
  /// "131.2–118.6".
  public static func score(_ title: ChampionsSlice.Title) -> String? {
    guard let other = title.runnerUp, !title.champion.points.isNone, !other.points.isNone else { return nil }
    return "\(title.champion.points.text)–\(other.points.text)"
  }
  /// "2 lost finals".
  public static func lost(_ seed: ChampionsSlice.Seed) -> String? { seed.lost == 0 ? nil : "\(seed.lost) lost \(seed.lost == 1 ? "final" : "finals")" }
}

public enum SeasonWords {
  /// "Upset", "Last spot": what a story is.
  public static func kind(_ kind: PlayedSeasonSlice.Story.Kind) -> String {
    switch kind {
    case .title: "Title"
    case .upset: "Upset"
    case .escape: "Close win"
    case .bubble: "Last spot"
    case .thriller: "Close game"
    case .rout: "Blowout"
    case .streak: "Hot streak"
    case .slump: "Slump"
    case .you: "You"
    }
  }
  /// "Week 14", "Semifinals".
  public static func when(_ story: PlayedSeasonSlice.Story) -> String { story.when == "standings" ? "Final standings" : story.when.prefix(1).uppercased() + story.when.dropFirst() }
  /// A game retold: who won it, over whom, and the two scores as they are written in its sentence.
  public struct Game: Equatable, Sendable {
    public var winner: TeamRef
    public var loser: TeamRef
    public var scores: (winner: String, loser: String)

    public static func == (a: Game, b: Game) -> Bool { a.winner == b.winner && a.loser == b.loser && a.scores == b.scores }
  }
  public static func game(_ story: PlayedSeasonSlice.Story) -> Game? {
    guard let loser = story.b, let score = story.parts.lazy.compactMap({ $0.text.firstMatch(of: /([0-9]+(?:\.[0-9]+)?)–([0-9]+(?:\.[0-9]+)?)/) }).first, score.output.1.contains(".") else { return nil }
    return Game(winner: story.a, loser: loser, scores: (String(score.output.1), String(score.output.2)))
  }
  public static func final(_ slice: PlayedSeasonSlice) -> Game? { slice.stories.first { $0.kind == .title }.flatMap(game) }
  /// What happened on the way, first to last. The title and your own season have their own places.
  public static func moments(_ slice: PlayedSeasonSlice) -> [Moment] {
    slice.stories.filter { $0.kind != .title && $0.kind != .you }.map { Moment(story: $0, when: when($0), kind: kind($0.kind), game: $0.kind == .bubble ? nil : game($0)) }
  }
  public struct Moment: Equatable, Sendable {
    public var story: PlayedSeasonSlice.Story
    public var when: String
    /// "Upset".
    public var kind: String
    /// One that says it all by its score. Without it there are the story's own words, as for how the last spot was decided.
    public var game: Game?

    public var spoken: String {
      [when, kind, game.map { "\($0.winner.name) beat \($0.loser.name), \($0.scores.winner) to \($0.scores.loser)" } ?? WeekWords.text(story.parts)].joined(separator: ", ")
    }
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
    /// "5 simulations so far: 3 playoff spots, 1 title", once there is more than one.
    public var words: String? {
      func count(_ n: Int, _ one: String) -> String { "\(n == 0 ? "no" : "\(n)") \(one)\(n == 1 ? "" : "s")" }
      return seasons > 1 ? "\(seasons) simulations so far: \(count(made, "playoff spot")), \(count(titles, "title"))" : nil
    }
  }
}
