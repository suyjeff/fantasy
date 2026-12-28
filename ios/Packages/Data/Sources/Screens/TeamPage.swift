import Foundation
import Slices

/// What the Team tab and its two trays say. Every figure comes from the slice as it is written there.
public enum TeamWords {
  /// How sure the pick is, by how far ahead of the next his odds to score the most are. Whose name it is stands beside it.
  public enum Call: String, Sendable { case clear = "Clear pick", close = "Close call", none = "No clear pick" }
  public static func verdict(_ slice: StartSitSlice) -> Call {
    guard slice.pick != nil else { return .none }
    let odds = slice.options.compactMap(\.top.n).sorted(by: >)
    return odds.count > 1 && odds[0] - odds[1] >= 0.2 ? .clear : .close
  }

  /// One change to make: whoever has the slot now, or nobody, and who should.
  public struct Change: Equatable, Sendable {
    public var row: LineupRow
    public var text: String
    public var gain: String
    public var opens: Route?
  }
  /// The change that adds the most, or with none to make the start the projections barely separate.
  public static func change(_ slice: LineupSlice) -> Change? {
    if let row = slice.rows.filter({ $0.swap != nil }).max(by: { ($0.swap?.gain.n ?? 0) < ($1.swap?.gain.n ?? 0) }), let swap = row.swap {
      let over = row.player.map { "over \($0.name)" } ?? "at \(slot(row.slot) ?? row.slot)"
      return Change(row: row, text: "Start \(swap.player.name) \(over)", gain: swap.gain.text, opens: weigh(row))
    }
    guard let close = slice.closest, let row = slice.rows.first(where: { $0.player?.id == close.start.id }) else { return nil }
    return Change(row: row, text: "Start \(close.start.name) over \(close.bench.name)", gain: "+\(close.gap.text)", opens: .startSit([close.start.id, close.bench.id]))
  }
  /// What to know about a starter that the change over the list doesn't say.
  public static func note(_ row: LineupRow, _ slice: LineupSlice) -> String? {
    if row.index == change(slice)?.row.index { return nil }
    if let swap = row.swap { return "Start \(swap.player.short), \(swap.gain.text) pts" }
    if row.sit { return "Not in your best lineup" }
    if let close = slice.closest, close.start.id == row.player?.id { return "Only \(close.gap.text) pts over \(close.bench.short)" }
    return nil
  }
  /// A slot by its name, where it isn't one position.
  public static func slot(_ slot: String) -> String? {
    switch slot {
    case "SF": "Superflex"
    case _ where slot.contains("FLEX"): "Flex"
    default: nil
    }
  }
  /// "QB @ TEN", or "Flex, WR @ NYG".
  public static func place(_ player: PlayerRef, in slot: String? = nil, game: String?) -> String {
    let game = game == "BYE" ? "bye" : game
    let him = game == "bye" ? "\(player.pos), bye" : [player.pos, game].compactMap { $0 }.joined(separator: " ")
    return [slot.flatMap(self.slot), him].compactMap { $0 }.joined(separator: ", ")
  }
  /// The players to weigh for a slot, whoever has it first. Nil when there is nobody else, or his game has started.
  public static func weigh(_ row: LineupRow) -> Route? {
    let ids = ([row.player] + row.against).compactMap { $0?.id }
    return row.against.isEmpty || ids.count < 2 ? nil : .startSit(ids)
  }
  /// "45% to beat Tight Leading. Start players with a high ceiling."
  public static func elimination(_ one: LineupSlice.Elimination) -> String {
    [one.win.isNone ? nil : "\(one.win.text) to beat \(one.opponent.name).", lean(one).map { "\($0)." }].compactMap { $0 }.joined(separator: " ")
  }
  /// "Start players with a high ceiling".
  public static func lean(_ one: LineupSlice.Elimination) -> String? { one.lean.map { "Start players with a high \($0.rawValue)" } }

  // ---------- Waivers ----------

  public struct Group: Equatable, Sendable {
    public var title: String
    /// What every gain in it counts.
    public var counts: String
    public var moves: [WaiverMove]
  }
  /// The moves that gain something, by the decision each one is and in the engine’s order. Backups to your starters are left
  /// out: until somebody is hurt they gain nothing.
  public static func groups(_ moves: [WaiverMove], week: Int?) -> [Group] {
    [(WaiverMove.Kind.add, "Lineup Upgrades"), (.stream, "Streamers"), (.stash, "Bench Stashes")].compactMap { kind, title in
      let some = moves.filter { $0.kind == kind && ($0.gain.n ?? 0) >= 0.05 }
      guard let first = some.first else { return nil }
      return Group(title: title, counts: first.gainOf == week.map { "week \($0)" } ? "this week" : first.gainOf.hasPrefix("week") ? "in \(first.gainOf)" : first.gainOf, moves: some)
    }
  }
  /// "TE, bid $1, drop Worthy".
  public static func about(_ move: WaiverMove) -> String {
    [move.player.pos, move.bid.map { "bid \($0.bid.text)" }, move.drop.map { "drop \($0.short)" }].compactMap { $0 }.joined(separator: ", ")
  }
  /// A gain's unit, said: "points a week", "points in week 5".
  public static func spoken(gainOf: String) -> String {
    gainOf == "pts/wk" ? "points a week" : gainOf.hasPrefix("week") ? "points in \(gainOf)" : "points a week \(gainOf)"
  }
  public static func budget(_ faab: WaiversSlice.Budget) -> String {
    "\(faab.left.text) FAAB left. " + (faab.richer == 0 ? "Most in your league." : faab.richer == 1 ? "1 team has more." : "\(faab.richer) teams have more.")
  }
  public static let hold = "No add is worth much this week. Bid the minimum or save your FAAB."

  public static func sort(_ sort: FreeAgentSort) -> String {
    switch sort {
    case .gain: "Lineup Gain"
    case .week: "This Week"
    case .value: "Weeks Ahead"
    case .trend: "Most Added"
    }
  }
  /// What the figure on a free agent's row is.
  public static func key(_ sort: FreeAgentSort) -> String {
    switch sort {
    case .gain: "Pts/wk gained"
    case .week: "Projected"
    case .value: "Value"
    case .trend: "Adds today"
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
    case .week: "Best this week"
    case .upside: "Highest ceiling"
    case .hold: "Best to keep"
    case nil: nil
    }
  }
  /// "vs PHI, easy matchup".
  public static func game(_ line: StreamLine) -> String {
    [line.game, line.matchup == .easy ? "easy matchup" : line.matchup == .tough ? "tough matchup" : nil].compactMap { $0 }.joined(separator: ", ")
  }

  /// "RB, KC, bid $46". That he is free goes without saying; when he clears waivers doesn't.
  public static func about(_ row: FreeAgentRow) -> String {
    let standing = row.standing == "Free agent" ? nil : row.standing.prefix(1).lowercased() + row.standing.dropFirst()
    return [row.player.pos, row.player.unit ? nil : row.player.nfl, standing, row.bid.isNone ? nil : "bid \(row.bid.text)"].compactMap { $0 }.joined(separator: ", ")
  }

  // ---------- The roster ----------

  /// What the figure on every row of your roster is.
  public enum Measure: String, Hashable, Sendable, CaseIterable {
    case perWeek = "Pts/wk", value = "Value", week = "This week"

    public func of(_ row: RosterLine) -> Figure {
      switch self {
      case .perWeek: row.perWeek
      case .value: row.value
      case .week: row.week.ours
      }
    }
  }
  /// A strength's or a weakness's second line: its first sentence.
  public static func about(_ fact: Fact) -> String { fact.detail.components(separatedBy: ". ")[0].trimmingSuffix(".") }

  /// "RB12, bye 14".
  public static func detail(_ row: RosterLine) -> String? {
    let parts = [row.posRank, row.bye.map { "bye \($0)" }, row.read.map { "yours \($0.text)" }].compactMap { $0 }
    let line = parts.joined(separator: ", ")
    return parts.isEmpty ? nil : line.prefix(1).uppercased() + line.dropFirst()
  }
  /// Those with a headline in the last day, as the engine orders them.
  public static func news(_ rows: [RosterLine]) -> [RosterLine] { rows.filter { $0.fresh && $0.news != nil } }
}

extension String {
  fileprivate func trimmingSuffix(_ end: String) -> String { hasSuffix(end) ? String(dropLast(end.count)) : self }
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
    unit = gain == nil ? nil : move?.gainOf ?? "pts/wk"
    let at = slice.slot.map { "Starts at \($0)" } ?? (move == nil && slice.gain.isNone ? "Wouldn’t start for you" : nil)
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
