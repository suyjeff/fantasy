import Slices

/// What Week shows, first to last, by what part of the week it is (plans/ios/PLAN.md, section 13).
public enum WeekSection: String, Hashable, Sendable, CaseIterable {
  case reveal, last, matchup, decision, playing, playoffs, stakes, moves, injuries, next, others, games, champion, warnings

  public static func order(_ week: WeekSlice) -> [WeekSection] {
    let order: [WeekSection] =
      switch week.phase {
      // The decision is the first of the waiver moves, so it goes ahead of the next matchup and the rest after.
      case .reveal: [.reveal, .last, .decision, .matchup, .playoffs, .moves, .stakes, .injuries, .others, .games]
      case .before: [.matchup, .decision, .playoffs, .moves, .injuries, .stakes, .others, .games, .reveal]
      case .live: [.matchup, .decision, .playing, .others, .stakes, .playoffs, .games, .moves, .injuries, .reveal]
      case .settled: [.matchup, .stakes, .playoffs, .next, .decision, .others, .games, .moves, .injuries, .reveal]
      case .offseason: [.champion, .next, .decision, .moves, .injuries, .last]
      }
    return (order + [.warnings]).filter { $0.has(week) }
  }

  private func has(_ week: WeekSlice) -> Bool {
    switch self {
    case .reveal: week.reveal.week != nil || week.reveal.hold != nil
    case .last: week.last != nil
    case .matchup: week.matchup != nil
    case .decision: true
    case .playing: !WeekWords.mine(week.playing).isEmpty
    case .playoffs: week.playoffs != nil
    case .stakes: !WeekWords.stakes(week.stakes).isEmpty
    case .moves: !WeekWords.moves(week.moves).rest.isEmpty
    case .injuries: !week.injuries.isEmpty
    case .next: week.next != nil
    case .others: !week.others.isEmpty
    case .games: !week.games.isEmpty
    case .champion: week.champion != nil
    case .warnings: !week.warnings.isEmpty
    }
  }
}

/// What the matchup and Week's sections say. Every figure comes from the slice as it is written there.
public enum WeekWords {
  public static func title(_ week: WeekSlice) -> String { week.phase == .offseason ? "\(week.season) Season" : "Week \(week.week)" }

  // ---------- The matchup ----------

  /// Your matchup while the week is being played: from its first kickoff until every game's score is settled.
  public static func live(_ week: WeekSlice) -> MatchupRow? { week.phase == .live ? week.matchup : nil }
  /// "3 left · 3 on now", for starters who still have points to score. Nil with nobody to count, as with no projections.
  public static func left(_ side: SideScore, over: Bool) -> String? {
    if over || (side.left == 0 && side.playing == 0 && side.final > 0) { return "All done" }
    if side.left == 0, side.playing == 0 { return nil }
    return side.playing > 0 ? "\(side.left) left · \(side.playing) on now" : "\(side.left) left"
  }
  /// Where a score that isn't a projection or a final is heading.
  public static func heading(_ side: SideScore) -> String? {
    switch side.score.kind {
    case .live, .banked: side.expect.isNone ? nil : side.expect.text
    case .proj, .final: nil
    }
  }
  public static func decided(_ by: String?, over: Bool) -> String? {
    by.map { "\($0) \(over ? "decided" : $0.contains(" and ") ? "decide" : "decides") it" }
  }

  // ---------- What to do ----------

  /// The next thing to decide, and the rest. News and a player's growing role are only worth knowing.
  public static func moves(_ all: [MoveLine]) -> (next: MoveLine?, rest: [MoveLine]) {
    guard let i = all.firstIndex(where: { $0.kind != .news && $0.kind != .role }) else { return (nil, all) }
    var rest = all
    return (rest.remove(at: i), rest)
  }
  public static func text(_ parts: [Part]) -> String { parts.map(\.text).joined() }
  /// What a move opens: the claim for a pickup, the two weighed for a change to your lineup, and otherwise whoever it is about.
  public static func route(_ move: MoveLine) -> Route? {
    if move.kind == .add, let him = move.in { return .waiver(him.id) }
    if move.kind != .news, move.kind != .role, let on = move.in, let off = move.out { return .startSit([off.id, on.id]) }
    return player(move)
  }
  private static func player(_ move: MoveLine) -> Route? {
    (move.in?.id ?? move.out?.id ?? move.parts.lazy.compactMap(\.player).first).map { .player($0) }
  }

  public static func mine(_ playing: [PlayingNow]) -> [PlayingNow] { playing.filter { $0.side == .mine } }

  // ---------- What it's worth ----------

  public struct Line: Equatable, Sendable {
    public var label: String
    public var value: String
  }
  /// What a win and a loss do to your odds. In the playoffs the label says all but the win.
  public static func stakes(_ stake: Stake?) -> [Line] {
    guard let stake else { return [] }
    if stake.now.isNone { return stake.win.isNone ? [] : [Line(label: stake.label, value: stake.win.text)] }
    return [Line(label: "\(stake.label) now", value: stake.now.text), Line(label: "With a win", value: stake.win.text), Line(label: "With a loss", value: stake.loss.text)]
      .filter { $0.value != Figure.none }
  }

  public static func result(_ last: LastResult) -> String {
    [last.result?.rawValue, "\(last.mine.text)–\(last.theirs.text)"].compactMap { $0 }.joined(separator: " ")
  }

  // ---------- NFL games ----------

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

  /// "@ NYG · Q4 8:30", "vs DAL · Mon, Dec 7", or that he's off. Nil with no schedule to say.
  public static func game(_ side: SlotSide) -> String? {
    guard let game = side.game else { return nil }
    if isBye(game) { return "Bye" }
    return [game, side.clock ?? (side.score.kind == .final ? "Final" : side.day)].compactMap { $0 }.joined(separator: " · ")
  }
  /// The same, said.
  public static func spokenGame(_ side: SlotSide) -> [String?] {
    guard let game = side.game else { return [] }
    return isBye(game) ? ["bye"] : [spoken(game: game), side.clock ?? side.day]
  }
  private static func isBye(_ game: String) -> Bool { game == "BYE" }

  public static func names(_ players: [PlayerRef]) -> String { players.map(\.short).joined(separator: ", ") }

  // ---------- The reveal ----------

  /// The week's Power Rank: in and unseen, seen, or still to drop.
  public struct Reveal: Equatable, Sendable {
    public var title: String
    public var detail: String
    public var locked: Bool
    /// The week to play, once it is out.
    public var week: Int?
  }
  public static func reveal(_ card: RevealCard, _ phase: WeekPhase) -> Reveal? {
    // Once games are on, what is out is old news and what is coming isn't.
    if let week = card.week, card.hold == nil || phase == .reveal { return Reveal(title: "Week \(week) Power Rank", detail: card.seen ? "Seen" : "Ready", locked: false, week: week) }
    guard let hold = card.hold else { return nil }
    return Reveal(title: "Week \(hold.week) Power Rank", detail: [hold.drops, hold.in].compactMap { $0 }.joined(separator: " · "), locked: true)
  }
}

extension Figure {
  static let none = "–"
  /// There is nothing to say. `n` can be nil beside a text that says it ("15%").
  public var isNone: Bool { text == Self.none || text.isEmpty }
}
