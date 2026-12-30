import SwiftUI

/// What a run of games comes to: a ring with a part for each, wins in green and then losses in red, round an icon for how it went.
/// It stands before the words that say so.
public struct GamesBadge: View {
  private let wins: Int
  private let losses: Int
  private static let side: CGFloat = 44
  private static let line: CGFloat = 4

  public init(wins: Int, losses: Int) { (self.wins, self.losses) = (wins, losses) }

  public var body: some View {
    // The space seen between two parts, and the two round ends that reach into it.
    let gap = (3 + Self.line) / (.pi * (Self.side - Self.line))
    ZStack {
      ForEach(Array(GamesMath.arcs(wins: wins, losses: losses, gap: gap).enumerated()), id: \.offset) { _, arc in
        Circle().trim(from: arc.from, to: arc.to)
          .stroke((arc.won ? Tone.pos : .neg).ink ?? .words, style: StrokeStyle(lineWidth: Self.line, lineCap: .round))
          .rotationEffect(.degrees(-90))
      }
      .padding(Self.line / 2)
      IconImage(GamesMath.icon(wins: wins, losses: losses), size: 20).foregroundStyle(Ink.words)
    }
    .frame(width: Self.side, height: Self.side)
    .dynamicTypeSize(...DynamicTypeSize.large)
    .accessibilityHidden(true)
  }
}
