import Slices

/// What Week shows, first to last, by what part of the week it is (plans/ios/PLAN.md, section 13).
public enum WeekSection: String, Hashable, Sendable, CaseIterable {
  case reveal, last, matchup, playing, moves, plays, playoffs, news, injuries, next, others, games, champion, warnings

  public static func order(_ week: WeekSlice) -> [WeekSection] {
    let order: [WeekSection] =
      switch week.phase {
      // What to do comes after what it is for, and in a game after how it is going.
      case .reveal: [.reveal, .last, .matchup, .moves, .playoffs, .injuries, .news, .others]
      case .before: [.matchup, .moves, .injuries, .playoffs, .news, .others, .reveal]
      case .live: [.matchup, .playing, .moves, .plays, .others, .games, .playoffs, .injuries, .news, .reveal]
      case .settled: [.matchup, .plays, .moves, .playoffs, .next, .others, .injuries, .news, .reveal]
      case .offseason: [.champion, .next, .moves, .injuries, .news, .last]
      }
    return (order + [.warnings]).filter { $0.has(week) }
  }

  private func has(_ week: WeekSlice) -> Bool {
    switch self {
    case .reveal: week.reveal.week != nil || week.reveal.hold != nil
    case .last: week.last != nil
    case .matchup: week.matchup != nil
    case .playing: !WeekWords.mine(week.playing).isEmpty
    // Whether there are any is only known once they are read.
    case .plays: week.matchup != nil
    case .playoffs: week.playoffs != nil
    case .moves: !WeekWords.moves(week.moves).toDo.isEmpty
    case .news: !WeekWords.moves(week.moves).news.isEmpty
    case .injuries: !week.injuries.isEmpty
    case .next: !week.next.isEmpty
    case .others: !week.others.isEmpty
    case .games: !WeekWords.games(week, .live).isEmpty
    case .champion: week.champion != nil
    case .warnings: !week.warnings.isEmpty
    }
  }
}

/// What the matchup and Week's sections say. Every figure comes from the slice as it is written there.
public enum WeekWords {
  public static func title(_ week: WeekSlice) -> String { week.phase == .offseason ? "\(week.season) Season" : "Week \(week.week)" }

  /// Somewhere else to look than this week.
  public static func hasPast(_ week: WeekSlice) -> Bool { !week.past.isEmpty }
  /// One of the weeks to look at. This one has no number of its own to go by.
  public struct Stop: Equatable, Sendable {
    /// Nil for this week.
    public var week: Int?
    public var name: String
    /// "W", "L", "T", or "Now".
    public var mark: String?
    public var result: GameResult?
    public var spoken: String
  }
  public static func stops(_ week: WeekSlice) -> [Stop] {
    week.past.map { past in
      let result = past.result.map { $0 == .win ? "won" : $0 == .loss ? "lost" : "tied" }
      return Stop(week: past.week, name: "Week \(past.week)", mark: past.result?.rawValue, result: past.result, spoken: ["Week \(past.week)", result].compactMap { $0 }.joined(separator: ", "))
    } + [week.phase == .offseason ? Stop(name: "Now", spoken: title(week)) : Stop(name: "Week \(week.week)", mark: "Now", spoken: "Week \(week.week), now")]
  }

  // ---------- The matchup ----------

  /// Your matchup while the week is being played: from its first kickoff until every game's score is settled.
  public static func live(_ week: WeekSlice) -> MatchupRow? { week.phase == .live ? week.matchup : nil }
  /// "3 playing" and "3 to play", for starters who still have points to score, those on now first. Nobody to count, as with
  /// no projections, is no pieces.
  public static func toPlay(_ side: SideScore, over: Bool) -> [String] {
    if over { return ["Final"] }
    if side.left == 0, side.playing == 0, side.final > 0 { return ["All played"] }
    return [side.playing > 0 ? "\(side.playing) playing" : nil, side.left > 0 ? "\(side.left) to play" : nil].compactMap { $0 }
  }
  /// The same on one line. Nil with nobody to count.
  public static func left(_ side: SideScore, over: Bool) -> String? {
    let pieces = toPlay(side, over: over)
    return pieces.isEmpty ? nil : pieces.joined(separator: ", ")
  }
  /// Whoever has more points once it is over. Nil while it isn't, and for a tie.
  public static func winner(_ row: MatchupRow) -> TeamID? {
    guard row.over, let a = row.a.score.value.n, let b = row.b.score.value.n, a != b else { return nil }
    return a > b ? row.a.team.id : row.b.team.id
  }
  /// The NFL team that won, once the game is over.
  public static func winner(_ game: GameRow) -> String? {
    guard game.state == .final, let away = game.awayScore, let home = game.homeScore, away != home else { return nil }
    return away > home ? game.away : game.home
  }
  /// Where a score that isn't a projection or a final is heading.
  public static func heading(_ side: SideScore) -> String? {
    switch side.score.kind {
    case .live, .banked: side.expect.isNone ? nil : side.expect.text
    case .proj, .final: nil
    }
  }
  public static func decided(_ by: String?, over _: Bool) -> String? {
    by.flatMap { $0 == "Final" ? nil : $0 }.map { "\($0.contains(" and ") ? "Key players" : "Key player"): \($0)" }
  }

  // ---------- What to do ----------

  /// What there is to do, and what is only worth knowing: news, and a player's changing role.
  public static func moves(_ all: [MoveLine]) -> (toDo: [MoveLine], news: [MoveLine]) { (all.filter { !isNews($0) }, all.filter(isNews)) }
  private static func isNews(_ move: MoveLine) -> Bool { move.kind == .news || move.kind == .role }
  public static func text(_ parts: [Part]) -> String { parts.map(\.text).joined() }
  /// What a move opens: the claim for a pickup, the two weighed for a change to your lineup, and otherwise whoever it is about.
  public static func route(_ move: MoveLine) -> Route? {
    if move.kind == .add, let him = move.in { return .waiver(him.id) }
    if move.kind != .news, move.kind != .role, let on = move.in, let off = move.out { return .startSit([off.id, on.id]) }
    return player(move)
  }
  private static func player(_ move: MoveLine) -> Route? {
    (move.in?.id ?? move.out?.id).map { .player($0) }
  }

  public static func mine(_ playing: [PlayingNow]) -> [PlayingNow] { playing.filter { $0.side == .mine } }

  // ---------- What it's worth ----------

  /// Odds as they are, and what a win and a loss make them. In the playoffs there can be only what the game is for.
  public struct Stakes: Equatable, Sendable {
    public var now: String
    public var win: Way?
    public var loss: Way?
  }
  /// What the odds would be, and whether that is better than now, worse, or next to no change.
  public struct Way: Equatable, Sendable {
    public var odds: String
    public var change: Change
  }
  public enum Change: Sendable { case up, down, little }
  public static func stakes(_ stake: Stake?) -> Stakes? {
    guard let stake else { return nil }
    if stake.now.isNone { return stake.win.isNone ? nil : Stakes(now: stake.win.text) }
    return Stakes(now: stake.now.text, win: way(stake.win, from: stake.now), loss: way(stake.loss, from: stake.now))
  }
  /// Under three points is next to none, as it is for a result to pick (`WhatIfWords`).
  private static func way(_ odds: Figure, from now: Figure) -> Way? {
    guard !odds.isNone else { return nil }
    let by = (odds.n ?? 0) - (now.n ?? 0)
    return Way(odds: odds.text, change: abs(by) < 0.03 ? .little : by > 0 ? .up : .down)
  }

  /// "Your Playoff Odds", and in a game for a place what it is for: "Playing For".
  public static func title(_ stake: Stake) -> String { stake.label == "Playing for" ? "Playing For" : "Your \(stake.label.capitalized)" }

  public static func result(_ last: LastResult) -> String {
    [last.result?.rawValue, "\(last.mine.text)–\(last.theirs.text)"].compactMap { $0 }.joined(separator: " ")
  }

  // ---------- NFL games ----------

  /// Those with somebody of yours or your opponent's in them, on now, still to come or over.
  public static func games(_ week: WeekSlice, _ state: GameRow.State) -> [GameRow] {
    week.games.filter { $0.state == state && !($0.mine.isEmpty && $0.theirs.isEmpty) }
  }
  /// "KC 23, LAR 10", or "SF at NYG" until there is a score.
  public static func title(_ game: GameRow) -> String {
    guard let away = game.awayScore, let home = game.homeScore else { return "\(game.away) at \(game.home)" }
    return "\(game.away) \(away), \(game.home) \(home)"
  }
  /// When, or how far along.
  public static func when(_ game: GameRow) -> String {
    switch game.state {
    case .pre: game.day
    case .live: game.clock ?? "Live"
    case .final: "Final"
    }
  }
  /// How much of your odds a game still holds; nil once it's over, or with nobody of yours or theirs in it.
  public static func swing(_ game: GameRow) -> String? { game.state == .final || game.swing.isNone ? nil : game.swing.text }
  /// "@ NYG", as it should be said.
  public static func spoken(game: String) -> String {
    game.hasPrefix("@ ") ? "at " + game.dropFirst(2) : game.hasPrefix("vs ") ? "against " + game.dropFirst(3) : game
  }

  /// "@ NYG, Q4 8:30", "vs DAL, Mon, Dec 7", or that he's off. Nil with no schedule to say.
  public static func game(_ side: SlotSide) -> String? {
    guard let game = side.game else { return nil }
    if isBye(game) { return "Bye" }
    return [game, side.clock ?? (side.score.kind == .final ? "Final" : side.day)].compactMap { $0 }.joined(separator: ", ")
  }
  /// The same, said.
  public static func spokenGame(_ side: SlotSide) -> [String?] {
    guard let game = side.game else { return [] }
    return isBye(game) ? ["bye"] : [spoken(game: game), side.clock ?? side.day]
  }
  private static func isBye(_ game: String) -> Bool { game == "BYE" }

  public static func names(_ players: [PlayerRef]) -> String { players.map(\.short).joined(separator: ", ") }

  // ---------- The reveal ----------

  /// The week's Power Rank: in and unseen, seen, or still to come out.
  public struct Reveal: Equatable, Sendable {
    public var title: String
    /// "Out now", when it is unseen, or when it comes out. Empty once seen.
    public var detail: String
    public var seen: Bool
    public var locked: Bool
    /// The week to play, once it is out.
    public var week: Int?
  }
  public static func reveal(_ card: RevealCard, _ phase: WeekPhase) -> Reveal? {
    // Once games are on, what is out is old news and what is coming isn't.
    if let week = card.week, card.hold == nil || phase == .reveal { return Reveal(title: "Week \(week) Power Rank", detail: card.seen ? "" : "Out now", seen: card.seen, locked: false, week: week) }
    guard let hold = card.hold else { return nil }
    return Reveal(title: "Week \(hold.week) Power Rank", detail: hold.drops, seen: false, locked: true)
  }
}

extension Figure {
  static let none = "–"
  /// There is nothing to say. `n` can be nil beside a text that says it ("15%").
  public var isNone: Bool { text == Self.none || text.isEmpty }
}
