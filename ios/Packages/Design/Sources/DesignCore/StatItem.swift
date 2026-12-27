/// A headline figure for a tile: its label, the value with its unit, and at most one note under it.
public struct StatItem: Hashable, Sendable {
  public enum Note: Hashable, Sendable {
    /// A change against something named, always together: "+3.2 vs average".
    case versus(String, Tone, String)
    /// A state worth a glance: "4th of 12", "1 swap".
    case badge(String, Tone)
    case plain(String)

    public var spoken: String {
      switch self {
      case .versus(let change, _, let reference): "\(Spoken.figure(change)) versus \(reference)"
      case .badge(let text, _), .plain(let text): text
      }
    }
  }

  public let label: String
  public let value: String
  public let unit: String?
  public let note: Note?
  /// From 0 to 1, for a short bar beside the note: odds and shares.
  public let share: Double?
  public let tone: Tone
  /// What the UI tests call it.
  public let id: String?
  private let said: String?

  /// `said` is for VoiceOver, where the label is short for something.
  public init(_ label: String, _ value: String, unit: String? = nil, note: Note? = nil, share: Double? = nil, tone: Tone = .neutral, said: String? = nil, id: String? = nil) {
    let blank = Spoken.figure(value) == "no figure"
    self.label = label
    self.value = value
    // "– pts/wk" or "+0.0 vs average" under a missing figure would read as data.
    self.unit = blank ? nil : unit
    if blank, case .versus = note { self.note = nil } else { self.note = note }
    self.share = share
    self.tone = tone
    self.said = said
    self.id = id
  }

  public var spoken: String {
    said ?? Spoken.sentence([label, [Spoken.figure(value), unit].compactMap { $0 }.joined(separator: " "), note?.spoken])
  }
}
