import SwiftUI

/// One line of the case for something.
public struct Reason: Hashable, Sendable {
  public let text: String
  public let tone: Tone
  /// A short claim on its own line, which `text` then explains.
  public let claim: String?

  public init(_ text: String, _ tone: Tone = .neutral, claim: String? = nil) {
    self.text = text
    self.tone = tone
    self.claim = claim
  }
}

/// The case for something, one line per reason, with what each does to it: helps, hurts, or a caution.
public struct Reasons: View {
  private let items: [Reason]

  public init(_ items: [Reason]) { self.items = items }

  public var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      ForEach(Array(items.enumerated()), id: \.offset) { index, item in
        if index > 0 { SoftLine() }
        HStack(alignment: .top, spacing: 10) {
          IconImage(icon(item.tone), size: 20, relativeTo: .subheadline).toned(item.tone, neutral: .detail)
          VStack(alignment: .leading, spacing: 1) {
            if let claim = item.claim { Text(claim).textRole(.label) }
            Text(item.text).textRole(.body).foregroundStyle(item.claim == nil ? Ink.words : .detail)
          }
          .fixedSize(horizontal: false, vertical: true)
          Spacer(minLength: 0)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(item.tone.spoken + Spoken.sentence([item.claim, item.text]))
      }
    }
  }

  private func icon(_ tone: Tone) -> Icon {
    switch tone {
    case .pos: .helps
    case .neg: .hurts
    case .warn: .alert
    case .neutral, .accent: .info
    }
  }
}
