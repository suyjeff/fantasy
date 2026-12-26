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

/// The case for something, one line per reason: plus helps, minus hurts, an exclamation mark is a caution.
public struct Reasons: View {
  private let items: [Reason]
  @ScaledMetric(relativeTo: .footnote) private var mark = 20.0

  public init(_ items: [Reason]) {
    self.items = items
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      ForEach(Array(items.enumerated()), id: \.offset) { index, item in
        if index > 0 { Divider() }
        HStack(alignment: .firstTextBaseline, spacing: 10) {
          Text(item.tone.mark)
            .textRole(.detailFigure)
            .toned(item.tone, neutral: .ink(.detail))
            .frame(width: mark, height: mark)
            .washed(item.tone, radius: 5)
          VStack(alignment: .leading, spacing: 2) {
            if let claim = item.claim { Text(claim).textRole(.rowName) }
            Text(item.text).textRole(.rowDetail).foregroundStyle(Color.ink(.detail))
          }
          .fixedSize(horizontal: false, vertical: true)
          Spacer(minLength: 0)
        }
        .padding(.vertical, 8)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(item.tone.spoken + Spoken.sentence([item.claim, item.text]))
      }
    }
  }
}
