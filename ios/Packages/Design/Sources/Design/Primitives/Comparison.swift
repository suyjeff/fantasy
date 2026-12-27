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

/// The same few figures for two to four sides, the better of each in full ink and weight and the others quiet. Two stand at
/// the edges with the label between them; more are a table, the label at the start of its line and a column each.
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
    VStack(spacing: 0) {
      ForEach(rows) { row in
        Group {
          if names.count == 2, !size.isAccessibilitySize { mirrored(row) } else { line(row) }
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
    .frame(minHeight: 44)
  }

  private func line(_ row: ComparisonRow) -> some View {
    MeasureRow(row.label) {
      ForEach(row.figures.indices, id: \.self) { figure(row, $0).frame(maxWidth: .infinity) }
    }
  }

  private func figure(_ row: ComparisonRow, _ index: Int) -> some View {
    let isQuiet = !row.isChange && row.best != index
    return Text(row.figures[index]).textRole(.figure, quiet: isQuiet)
      .toned(row.isChange ? .change(row.figures[index]) : .neutral, neutral: isQuiet ? .detail : .words)
      .lineLimit(1).minimumScaleFactor(0.7)
  }

  private func spoken(_ row: ComparisonRow) -> String {
    let said = zip(names, row.figures).map { "\($0) \(Spoken.figure($1))" }
    return Spoken.sentence([row.label] + said + [row.best.flatMap { names.indices.contains($0) ? "\(names[$0]) is better" : nil }])
  }
}

/// A line of a table with three or four columns: what it measures, and a column for each side. Without a label it is the table's
/// head, whose columns stand over the others'. At the accessibility sizes the label is over its figures.
public struct MeasureRow<Columns: View>: View {
  private let label: String?
  private let columns: Columns
  @Environment(\.dynamicTypeSize) private var size
  @ScaledMetric(relativeTo: .footnote) private var labels = 84.0

  public init(_ label: String?, @ViewBuilder columns: () -> Columns) {
    self.label = label
    self.columns = columns()
  }

  public var body: some View {
    if size.isAccessibilitySize {
      VStack(alignment: .leading, spacing: 2) {
        if label != nil { words }
        HStack(alignment: .top, spacing: Card.seam) { columns }
      }
      .padding(.vertical, 8)
    } else {
      HStack(spacing: 8) {
        words.frame(width: labels, alignment: .leading)
        HStack(alignment: .top, spacing: Card.seam) { columns }.frame(maxWidth: .infinity)
      }
      .frame(minHeight: 44)
    }
  }

  private var words: some View { Text(label ?? "").textRole(.detail).foregroundStyle(Ink.detail).fixedSize(horizontal: false, vertical: true) }
}
