import SwiftUI

/// One thing measured for each side.
public struct ComparisonRow: Identifiable, Hashable, Sendable {
  public let label: String
  public let figures: [String]
  /// Which has the better of it, or nil when none does.
  public let best: Int?
  /// Each figure is a gain or a loss, in its colour.
  public let isChange: Bool
  public var id: String { label }

  public init(_ label: String, _ figures: [String], best: Int?, isChange: Bool = false) {
    self.label = label
    self.figures = figures
    self.best = best
    self.isChange = isChange
  }
}

extension Tone {
  /// A gain's or a loss's, by the sign it is written with.
  public static func change(_ figure: String) -> Tone {
    guard figure.contains(where: { ("1"..."9").contains($0) }) else { return .neutral }
    return figure.hasPrefix("+") ? .pos : figure.hasPrefix("−") ? .neg : .neutral
  }
}

/// The same few figures for two to four sides, the better of each filled. Two stand at the edges with the label between
/// them; more have a box a measure, a column each.
public struct Comparison: View {
  private let rows: [ComparisonRow]
  private let names: [String]
  @Environment(\.dynamicTypeSize) private var size

  /// `names` are the sides', for VoiceOver.
  public init(_ rows: [ComparisonRow], names: [String]) {
    self.rows = rows
    self.names = names
  }

  public var body: some View {
    VStack(spacing: Card.seam) {
      ForEach(rows) { row in
        Group {
          if names.count == 2, !size.isAccessibilitySize { mirrored(row) } else { under(row) }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken(row))
      }
    }
  }

  private func mirrored(_ row: ComparisonRow) -> some View {
    HStack(spacing: 8) {
      figure(row, 0).frame(maxWidth: .infinity, alignment: .leading)
      Text(row.label).textRole(.detail).foregroundStyle(Ink.detail).multilineTextAlignment(.center).layoutPriority(1)
      figure(row, 1).frame(maxWidth: .infinity, alignment: .trailing)
    }
    .frame(minHeight: 40)
  }

  private func under(_ row: ComparisonRow) -> some View {
    MeasureBox(row.label) {
      ForEach(row.figures.indices, id: \.self) { figure(row, $0).frame(maxWidth: .infinity) }
    }
  }

  @ViewBuilder private func figure(_ row: ComparisonRow, _ index: Int) -> some View {
    let text = Text(row.figures[index]).textRole(.figure, weight: row.best == index ? .semibold : nil).toned(row.isChange ? .change(row.figures[index]) : .neutral).lineLimit(1).minimumScaleFactor(0.7)
    if row.best == index {
      text.padding(.horizontal, 10).frame(minHeight: 32).ground(.hero, in: Capsule())
    } else {
      // Gains and losses are never filled, so they stand at the edges.
      text.padding(.horizontal, row.isChange ? 0 : 10).frame(minHeight: 32)
    }
  }

  private func spoken(_ row: ComparisonRow) -> String {
    let said = zip(names, row.figures).map { "\($0) \(Spoken.figure($1))" }
    return Spoken.sentence([row.label] + said + [row.best.flatMap { names.indices.contains($0) ? "\(names[$0]) is better" : nil }])
  }
}

/// One measure of three or four sides: what it is, over a column for each. A box holds the two together, or the label reads
/// as the middle column's.
public struct MeasureBox<Columns: View>: View {
  private let label: String
  private let columns: Columns

  public init(_ label: String, @ViewBuilder columns: () -> Columns) {
    self.label = label
    self.columns = columns()
  }

  public var body: some View {
    VStack(spacing: 2) {
      Text(label).textRole(.detail).foregroundStyle(Ink.detail)
      HStack(alignment: .top, spacing: Card.seam) { columns }
    }
    .padding(.horizontal, 4)
    .padding(.top, 8)
    .padding(.bottom, 6)
    .frame(maxWidth: .infinity)
    .ground(.box, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
  }
}
