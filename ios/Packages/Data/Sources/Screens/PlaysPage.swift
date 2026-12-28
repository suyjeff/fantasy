import Slices

/// Whose scores and big plays are on the field.
public enum PlaysShown: Hashable, Sendable, CaseIterable {
  case both, mine, theirs

  public var title: String {
    switch self {
    case .both: "Both"
    case .mine: "Yours"
    case .theirs: "Theirs"
    }
  }
}

/// What the scoring field and its lists say.
public enum PlayWords {
  public static let title = "Scores and Big Plays"

  public static func plays(_ slice: PlaysSlice, _ shown: PlaysShown) -> [ScoringPlay] {
    switch shown {
    case .both: slice.plays
    case .mine: slice.plays.filter { $0.side == .mine }
    case .theirs: slice.plays.filter { $0.side == .theirs }
    }
  }
  /// For a card among others: the scores, and the newest play whatever it was.
  public static func brief(_ slice: PlaysSlice) -> [ScoringPlay] { slice.plays.enumerated().filter { $0.offset == 0 || isScore($0.element.kind) }.map(\.element) }
  /// What puts points on the board, and not only on a fantasy team's.
  public static func scores(_ plays: [ScoringPlay]) -> [ScoringPlay] { plays.filter { isScore($0.kind) } }
  public static func big(_ plays: [ScoringPlay]) -> [ScoringPlay] { plays.filter { !isScore($0.kind) } }
  public static func isScore(_ kind: ScoringPlay.Kind) -> Bool {
    switch kind {
    case .td, .fg, .safety: true
    case .big, .takeaway: false
    }
  }

  /// "14-yd TD catch, Q2 14:30".
  public static func detail(_ play: ScoringPlay) -> String { "\(play.what), \(play.clock)" }

  /// A side's plays in one sentence, for whoever can't see the field: "Dense Tables: 3 scores and 7 big plays, +34.1 points".
  public static func summary(_ side: PlaysSlice.Side) -> String {
    let counts = [count(side.scores, "score"), count(side.big, "big play")].compactMap { $0 }
    return counts.isEmpty ? "\(side.team.name): none yet" : "\(side.team.name): \(counts.joined(separator: " and ")), \(side.points.text) points"
  }
  private static func count(_ n: Int, _ what: String) -> String? { n == 0 ? nil : "\(n) \(what)\(n == 1 ? "" : "s")" }

  /// Why there is nothing on the field.
  public static func none(_ slice: PlaysSlice, _ shown: PlaysShown) -> String {
    if slice.waiting > 0 { return slice.waiting == 1 ? "1 game’s plays aren’t in yet." : "\(slice.waiting) games’ plays aren’t in yet." }
    return switch shown {
    case .both: "Touchdowns, field goals and long gains by either team’s starters show up here."
    case .mine: "Your starters have none yet."
    case .theirs: "Their starters have none yet."
    }
  }

  /// A place on the drawn field, both ends a share of it: you score at its right end and they at its left, so each side sees the
  /// field from behind its own goal line. A kick stops between the posts, and a touchdown before the end zone's edge.
  public static func place(_ spot: FieldSpot, _ side: PlayingNow.Side) -> (x: Double, y: Double) {
    let x = (min(106, max(-6, spot.x)) + 10) / 120, y = min(0.95, max(0.05, spot.y))
    return side == .mine ? (x, y) : (1 - x, 1 - y)
  }
}
