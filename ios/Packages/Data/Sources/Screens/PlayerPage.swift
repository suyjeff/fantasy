import Slices

/// What a player's tray says. Every figure comes from the slice as it is written there.
public enum PlayerWords {
  public struct Line: Equatable, Sendable {
    public var label: String
    public var value: String
  }

  /// What stands beside his figure: where he's heading, what was projected, what the betting lines come to, and Sleeper's
  /// projection when it is a point or more off ours.
  public static func beneath(_ slice: PlayerSlice) -> [Line] {
    var out: [Line] = []
    func add(_ label: String, _ figure: Figure?) { if let figure, !figure.isNone { out.append(Line(label: label, value: figure.text)) } }
    add("Heading for", slice.heading)
    if slice.score?.kind != .proj { add("Projected", slice.proj.ours) }
    if let ours = slice.proj.ours.n, let theirs = slice.proj.sleeper.n, abs(ours - theirs) >= 1 { add("Sleeper", slice.proj.sleeper) }
    if let market = slice.market, market.week == slice.week { add("Betting lines", market.pts) }
    return out
  }

  /// "Week 8 vs DEN", or "Week 8" with no opponent known.
  public static func week(_ week: PlayerSlice.WeekPoints) -> String { ["Week \(week.week)", week.label].compactMap { $0 }.joined(separator: " ") }

  // ---------- Your read ----------

  /// Whether there is anything to have a read on: not with no points ahead of him, unless you had one already.
  public static func readable(_ slice: PlayerSlice) -> Bool {
    guard let yours = slice.yours else { return false }
    return yours.pct != 0 || (yours.proj.n ?? 0) > 0 || (slice.perWeek.n ?? 0) > 0
  }
  /// The model's figure for the week the read is on, whatever the read is. Nil when it has none.
  public static func model(_ slice: PlayerSlice) -> String? {
    guard let yours = slice.yours, yours.week == slice.week, !slice.proj.ours.isNone else { return nil }
    return slice.proj.ours.text
  }
  /// Yours beside it: nil with no read, or no points that week for it to move.
  public static func yours(_ slice: PlayerSlice) -> String? {
    guard let yours = slice.yours, yours.pct != 0, (yours.proj.n ?? 0) > 0 else { return nil }
    return yours.proj.text
  }
}

extension PlayerSlice.YourRead {
  /// How long a new one lasts until you say: the week, or the season for a player with no points this week to move.
  public var lasts: ReadScope { pct == 0 && (proj.n ?? 0) <= 0 ? .season : scope }
  /// Which of the stops it stands at: the nearest, for one set where the stops were others.
  public var stop: Int { stops.indices.min { abs(stops[$0].pct - pct) < abs(stops[$1].pct - pct) } ?? 0 }
}
