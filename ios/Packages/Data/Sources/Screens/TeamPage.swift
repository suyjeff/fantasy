import Slices

/// What the Team tab and its two trays say. Every figure comes from the slice as it is written there.
public enum TeamWords {
  /// "+9.8 with 1 change", when your lineup isn't your best.
  public static func gain(_ slice: LineupSlice) -> String? {
    slice.changes > 0 && !slice.gain.isNone ? "\(slice.gain.text) with \(slice.changes) \(slice.changes == 1 ? "change" : "changes")" : nil
  }
  /// The players to weigh for a slot, whoever has it first. Nil when there is nobody else, or his game has started.
  public static func weigh(_ row: LineupRow) -> Route? {
    let ids = ([row.player] + row.against).compactMap { $0?.id }
    return row.against.isEmpty || ids.count < 2 ? nil : .startSit(ids)
  }
  /// "45% to beat Tight Leading. Lean on ceiling."
  public static func elimination(_ one: LineupSlice.Elimination) -> String {
    [one.win.isNone ? nil : "\(one.win.text) to beat \(one.opponent.name).", one.lean.map { "Lean on \($0.rawValue)." }].compactMap { $0 }.joined(separator: " ")
  }

  // ---------- Waivers ----------

  public struct Group: Equatable, Sendable {
    public var title: String
    public var moves: [WaiverMove]
  }
  /// The moves by the decision each one is, in the engine's order.
  public static func groups(_ moves: [WaiverMove]) -> [Group] {
    WaiverMove.Kind.allCases.compactMap { kind in
      let some = moves.filter { $0.kind == kind }
      return some.isEmpty ? nil : Group(title: title(kind), moves: some)
    }
  }
  static func title(_ kind: WaiverMove.Kind) -> String {
    switch kind {
    case .add: "Lineup Upgrades"
    case .stream: "Streams"
    case .stash: "Stashes"
    case .handcuff: "Handcuffs"
    }
  }
  /// "Bid $46, drop Sutton".
  public static func doing(_ move: WaiverMove) -> String? {
    let parts = [move.bid.map { "bid \($0.bid.text)" }, move.drop.map { "drop \($0.short)" }].compactMap { $0 }.joined(separator: ", ")
    return parts.isEmpty ? nil : parts.prefix(1).uppercased() + parts.dropFirst()
  }
  /// What a gain counts, with "value/wk" and the rest said out.
  public static func of(_ unit: String) -> String {
    switch unit {
    case "per wk": "pts/wk"
    case "value/wk": "over a pickup"
    default: unit
    }
  }
  /// What every gain in a group counts, once over the rows. Nil when they differ, and each has to say its own.
  public static func unit(_ moves: [WaiverMove]) -> String? {
    guard let first = moves.first?.gainOf, moves.allSatisfy({ $0.gainOf == first }) else { return nil }
    return switch first {
    case "per wk": "Points a week"
    case "value/wk": "Points a week over a pickup"
    default: first.hasPrefix("wk ") ? "Points in week \(first.dropFirst(3))" : nil
    }
  }
  public static func budget(_ faab: WaiversSlice.Budget) -> String {
    "\(faab.left.text) FAAB left, " + (faab.richer == 0 ? "the most in your league" : faab.richer == 1 ? "1 team has more" : "\(faab.richer) teams have more")
  }
  public static let hold = "Your best add is worth little. Bid the minimum or hold: FAAB buys the most right after injuries."

  public static func sort(_ sort: FreeAgentSort) -> String {
    switch sort {
    case .gain: "For you"
    case .week: "This week"
    case .value: "Weeks ahead"
    case .trend: "Most added"
    }
  }
  /// What the figure on a free agent's row is.
  public static func key(_ sort: FreeAgentSort) -> String {
    switch sort {
    case .gain: "Points a week he adds to your best lineup, after the drop"
    case .week: "Projected points this week"
    case .value: "Points a week over a waiver pickup"
    case .trend: "Adds across Sleeper in the last day"
    }
  }
  public static func figure(_ row: FreeAgentRow, _ sort: FreeAgentSort) -> Figure {
    switch sort {
    case .gain: row.gain
    case .week: row.week
    case .value: row.value
    case .trend: row.trend
    }
  }

  public static func pick(_ line: StreamLine) -> String? {
    switch line.pick {
    case .week: "Best now"
    case .upside: "Upside"
    case .hold: "Best hold"
    case nil: nil
    }
  }
  /// "vs PHI · easy matchup".
  public static func game(_ line: StreamLine) -> String {
    [line.game, line.matchup == .easy ? "easy matchup" : line.matchup == .tough ? "tough matchup" : nil].compactMap { $0 }.joined(separator: " · ")
  }

  // ---------- The roster ----------

  /// "RB12 · Bye 14".
  public static func detail(_ row: RosterLine) -> String? {
    let parts = [row.posRank, row.bye.map { "Bye \($0)" }, row.read.map { "Your read \($0.text)" }].compactMap { $0 }
    return parts.isEmpty ? nil : parts.joined(separator: " · ")
  }
  /// Those with a headline in the last day, as the engine orders them.
  public static func news(_ rows: [RosterLine]) -> [RosterLine] { rows.filter { $0.fresh && $0.news != nil } }
}

/// What a claim's tray says: the move's own words and figures when he is one of your moves, and otherwise what he would add.
public struct WaiverWords: Equatable, Sendable {
  public var gain: String?
  public var unit: String?
  /// "Starts at WR".
  public var place: String?
  public var bid: Bid?
  public var text: String?
  public var drop: PlayerRef?
  /// Who else could go: "White, Tuten or Corum".
  public var others: String

  public init(_ slice: WaiverSlice) {
    let move = slice.move
    gain = move?.gain.text ?? (slice.gain.isNone ? nil : slice.gain.text)
    unit = gain == nil ? nil : move.map { TeamWords.of($0.gainOf) } ?? "pts/wk"
    let at = slice.slot.map { "Starts at \($0)" } ?? (move == nil && slice.gain.isNone ? "Wouldn't start for you" : nil)
    place = at
    bid = move?.bid ?? slice.bid
    text = move.map(\.text).flatMap { said in said == at || slice.reasons.contains { $0.text == said } ? nil : said }
    // Somebody's already is no claim, and a stash that names no drop leaves it to you.
    let out = move == nil && slice.gain.isNone ? nil : move?.drop ?? slice.drop
    drop = out
    let rest = slice.drops.filter { $0.id != out?.id }.prefix(3).map(\.short)
    others = rest.count > 1 ? rest.dropLast().joined(separator: ", ") + " or " + rest.last! : rest.first ?? ""
  }
}
