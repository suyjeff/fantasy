/// What a figure or a fact says: better, worse, a caution, or yours. `tone.ts` has the same names, and slices send them.
public enum Tone: String, CaseIterable, Sendable, Codable {
  case neutral, pos, neg, warn, accent

  /// The tone of a change: a gain, a loss, or neither within `edge`.
  public static func of(_ change: Double, edge: Double = 0.25) -> Tone {
    change > edge ? .pos : change < -edge ? .neg : .neutral
  }

  /// The mark that carries a reason's tone for anyone who can't tell its colour.
  public var mark: String {
    switch self {
    case .pos: "+"
    case .neg: "−"
    case .warn: "!"
    case .accent: "›"
    case .neutral: "i"
    }
  }

  /// The mark, as VoiceOver says it before the reason.
  public var spoken: String {
    switch self {
    case .pos: "Helps: "
    case .neg: "Hurts: "
    case .warn: "Caution: "
    case .accent, .neutral: ""
    }
  }

  /// Its colour, or nil for plain text. The accent is the reader's choice, so it isn't one ink.
  public var ink: Ink? {
    switch self {
    case .pos: .up
    case .neg: .down
    case .warn: .warn
    case .neutral, .accent: nil
    }
  }
}

/// The colour of an odds word's band (`OddsTone` in src/engine/behavior.ts).
public enum OddsTone: String, CaseIterable, Sendable, Codable {
  case pos, mid, warn, neg

  public var ink: Ink {
    switch self {
    case .pos: .up
    case .mid: .mid
    case .warn: .warn
    case .neg: .down
    }
  }
}
