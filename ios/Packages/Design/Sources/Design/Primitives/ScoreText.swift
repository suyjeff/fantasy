import SwiftUI

/// A fantasy score, marked by what it is the same way everywhere: one that is in is solid, a live one has a dot before it, and
/// a projection is in the quieter ink.
public struct ScoreText: View {
  private let shown: String
  private let kind: ScoreKind
  private let role: TypeRole
  private let dotted: Bool

  /// `dotted` is off where the clock is beside it, which says that the game is on.
  public init(_ shown: String, _ kind: ScoreKind, role: TypeRole = .figure, dotted: Bool = true) {
    self.dotted = dotted
    self.shown = shown
    self.kind = kind
    self.role = role
  }

  public var body: some View {
    HStack(spacing: 6) {
      if kind == .live, dotted { LiveDot() }
      Text(shown)
        .textRole(role, weight: kind == .projected ? .regular : nil)
        .monospacedDigit()
        .foregroundStyle(kind == .projected ? Ink.detail : Ink.words)
        .contentTransition(.numericText())
        .lineLimit(1)
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(kind.spoken(shown))
  }
}
