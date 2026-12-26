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

/// One player's game this week as it stands, every figure ready to show.
public struct WeekState: Hashable, Sendable {
  public var kind: ScoreKind
  public var value: String
  public var projected: String
  /// The quarter and clock of a game under way.
  public var clock: String?
  /// What he has plus his projection for the time left.
  public var heading: String?
  /// How far a final score landed from its projection.
  public var delta: String?
  public var deltaTone: Tone

  public init(
    kind: ScoreKind, value: String, projected: String, clock: String? = nil, heading: String? = nil, delta: String? = nil,
    deltaTone: Tone = .neutral
  ) {
    self.kind = kind
    self.value = value
    self.projected = projected
    self.clock = clock
    self.heading = heading
    self.delta = delta
    self.deltaTone = deltaTone
  }

  public var spoken: String {
    let score = kind.spoken(value)
    switch kind {
    case .projected, .banked: return score
    case .live:
      return Spoken.sentence([score, clock, heading.map { "heading for \(Spoken.figure($0))" }, "projected \(Spoken.figure(projected))"])
    case .final:
      return Spoken.sentence([score, delta.map { "\(Spoken.figure($0)) against a projection of \(Spoken.figure(projected))" }])
    }
  }
}
