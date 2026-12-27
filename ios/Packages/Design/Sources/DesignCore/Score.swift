/// What a fantasy score is. The four are never mixed up on screen: a final score is solid, a live one has a dot, a
/// projection is lighter over a dotted line, and a banked one is a team's points from finished games with more to come.
public enum ScoreKind: String, CaseIterable, Sendable, Codable {
  case projected = "proj"
  case live, final, banked

  /// "Projected 104.2", "88.1 so far", "Final 97.4".
  public func spoken(_ shown: String) -> String {
    let figure = Spoken.figure(shown)
    return switch self {
    case .projected: "Projected \(figure)"
    case .live: "Live, \(figure) so far"
    case .banked: "\(figure) so far, more games to play"
    case .final: "Final \(figure)"
    }
  }
}

