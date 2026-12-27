/// What a figure or a fact says: better, worse, in doubt, or yours. `tone.ts` has the same names, and slices send them.
public enum Tone: String, CaseIterable, Sendable, Codable {
  case neutral, pos, neg, warn, accent

  /// The tone of a change: a gain, a loss, or neither within `edge`.
  public static func of(_ change: Double, edge: Double = 0.25) -> Tone {
    change > edge ? .pos : change < -edge ? .neg : .neutral
  }

  /// What its icon says, for VoiceOver to say before the reason.
  public var spoken: String {
    switch self {
    case .pos: "Helps: "
    case .neg: "Hurts: "
    case .warn: "Caution: "
    case .accent, .neutral: ""
    }
  }

  /// Its colour, or nil for plain text.
  public var ink: Ink? {
    switch self {
    case .pos: .up
    case .neg: .down
    case .warn: .warn
    case .accent: .accent
    case .neutral: nil
    }
  }
}
