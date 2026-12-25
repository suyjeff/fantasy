import SwiftUI

/// A number that matters, with its label, unit and a line beneath.
public struct Figure: View {
  public enum Size: Sendable {
    /// The one figure a screen is about.
    case hero
    /// One that decides something.
    case large
    case row

    var role: TypeRole {
      switch self {
      case .hero: .heroScore
      case .large: .statFigure
      case .row: .rowFigure
      }
    }
  }

  private let label: String
  private let value: String
  private let unit: String?
  private let detail: String?
  private let size: Size
  private let tone: Tone

  public init(_ label: String, _ value: String, unit: String? = nil, detail: String? = nil, size: Size = .row, tone: Tone = .neutral) {
    self.label = label
    self.value = value
    self.unit = unit
    self.detail = detail
    self.size = size
    self.tone = tone
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(label).textRole(.rowDetail).foregroundStyle(Color.ink(.detail))
      HStack(alignment: .firstTextBaseline, spacing: 4) {
        Text(value).textRole(size.role).toned(tone).lineLimit(1).minimumScaleFactor(0.5)
        if let unit { Text(unit).textRole(.rowDetail).foregroundStyle(Color.ink(.detail)) }
      }
      if let detail { Text(detail).textRole(.rowDetail).foregroundStyle(Color.ink(.detail)) }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Spoken.sentence([label, [Spoken.figure(value), unit].compactMap { $0 }.joined(separator: " "), detail]))
  }
}

/// A change against something named, the two always together: "+3.2 vs average". The sign says it, and the colour repeats it.
public struct Versus: View {
  private let change: String
  private let tone: Tone
  private let reference: String

  public init(_ change: String, _ tone: Tone, _ reference: String) {
    self.change = change
    self.tone = tone
    self.reference = reference
  }

  public var body: some View {
    ProseText([.figure(change, tone), .words(" vs \(reference)")], spoken: StatItem.Note.versus(change, tone, reference).spoken)
  }
}

/// A signed change alone.
public struct Delta: View {
  private let change: String
  private let tone: Tone
  private let role: TypeRole

  public init(_ change: String, _ tone: Tone, role: TypeRole = .rowFigure) {
    self.change = change
    self.tone = tone
    self.role = role
  }

  public var body: some View {
    Text(change).textRole(role).toned(tone, neutral: .ink(.detail)).accessibilityLabel(Spoken.figure(change))
  }
}
