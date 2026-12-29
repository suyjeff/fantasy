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

/// The same few figures for two to four sides, the best of each on a fill and the others quiet. Two are the ends of a bar with
/// the label between them; more are a table, the label at the start of its line and a column each.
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
    VStack(spacing: names.count == 2 && !size.isAccessibilitySize ? 5 : 0) {
      ForEach(rows) { row in
        Group {
          if names.count == 2, !size.isAccessibilitySize { mirrored(row) } else { line(row) }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken(row))
        .accessibilityAddTraits(.isStaticText)
      }
    }
  }

  private func mirrored(_ row: ComparisonRow) -> some View {
    Facing(row.label, won: { row.best == $0 ? tone(row, $0) : nil }) { figure(row, $0) }
  }

  private func line(_ row: ComparisonRow) -> some View {
    MeasureRow(row.label) {
      ForEach(row.figures.indices, id: \.self) { figure(row, $0).padding(.horizontal, 4).frame(maxWidth: .infinity, minHeight: 36).modifier(Won(tone: row.best == $0 ? tone(row, $0) : nil)) }
    }
  }

  private func tone(_ row: ComparisonRow, _ index: Int) -> Tone { row.isChange ? .change(row.figures[index]) : .accent }

  private func figure(_ row: ComparisonRow, _ index: Int) -> some View {
    let isBest = row.best == index
    return FigureOf(row.figures[index], quiet: !isBest)
      .toned(isBest || row.isChange ? tone(row, index) : .neutral, neutral: .detail)
      .lineLimit(1).minimumScaleFactor(0.7)
  }

  private func spoken(_ row: ComparisonRow) -> String {
    let said = zip(names, row.figures).map { "\($0) \(Spoken.figure($1))" }
    return Spoken.sentence([row.label] + said + [row.best.flatMap { names.indices.contains($0) ? "\(names[$0]) is better" : nil }])
  }
}

/// A figure, or two with a word between them: "3 of 5", whose "of" is written as words are.
public struct FigureOf: View {
  private let parts: [Substring]
  private let quiet: Bool

  public init(_ text: String, quiet: Bool = false) { (parts, self.quiet) = (text.split(separator: " "), quiet) }

  public var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 5) {
      ForEach(Array(parts.enumerated()), id: \.offset) { _, part in
        if part.allSatisfy(\.isLetter) { Text(part).textRole(.detail) } else { Text(part).textRole(.figure, quiet: quiet) }
      }
    }
  }
}

/// Behind the best of several, in what it means: yours to take, or a gain.
private struct Won: ViewModifier {
  let tone: Tone?
  @Environment(\.colorSchemeContrast) private var contrast

  func body(content: Content) -> some View {
    let shape = RoundedRectangle(cornerRadius: 12, style: .continuous)
    content
      .background { if let tone { shape.fill(tone.wash) } }
      .overlay { if let ink = tone?.ink, contrast == .increased { shape.strokeBorder(ink, lineWidth: 1) } }
  }
}

extension Tone {
  /// A little of its colour, to stand its words on.
  var wash: AnyShapeStyle { self == .accent ? AnyShapeStyle(Ink.accentFill) : AnyShapeStyle((ink ?? .words).opacity(Wash.pill)) }
}

/// One thing measured of two sides, as a bar in three parts: what each has at the ends, and what it is between them. The
/// better end is filled. The label is a word or two on one line.
public struct Facing<End: View>: View {
  private let label: String
  private let won: (Int) -> Tone?
  private let end: (Int) -> End
  @Environment(\.colorSchemeContrast) private var contrast
  @ScaledMetric(relativeTo: .footnote) private var labels = 116.0

  /// `won` is the tone of an end that has the better of it.
  public init(_ label: String, won: @escaping (Int) -> Tone? = { _ in nil }, @ViewBuilder end: @escaping (Int) -> End) {
    self.label = label
    self.won = won
    self.end = end
  }

  public var body: some View {
    HStack(spacing: 3) {
      part(0)
      Text(label).textRole(.label).foregroundStyle(Ink.detail).lineLimit(1).minimumScaleFactor(0.8)
        .padding(.horizontal, 6)
        .frame(width: labels).frame(maxHeight: .infinity)
        .modifier(BarPart(first: false, last: false))
      part(1)
    }
    .frame(minHeight: 40)
    .fixedSize(horizontal: false, vertical: true)
  }

  private func part(_ index: Int) -> some View {
    end(index)
      .padding(.horizontal, 12)
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: index == 0 ? .leading : .trailing)
      .modifier(BarPart(first: index == 0, last: index == 1, tone: won(index)))
  }
}

/// Something known of one side only, in the same kind of bar: what it is, and its figure on a fill.
public struct FactBar: View {
  private let label: String
  private let icon: Icon?
  private let value: String
  private let unit: String?
  private let tone: Tone

  public init(_ label: String, icon: Icon? = nil, _ value: String, unit: String? = nil, tone: Tone = .neutral) {
    (self.label, self.icon, self.value, self.unit, self.tone) = (label, icon, value, unit, tone)
  }

  public var body: some View {
    HStack(spacing: 3) {
      HStack(spacing: 8) {
        if let icon { IconImage(icon, size: 18, relativeTo: .footnote) }
        Text(label).textRole(.label).foregroundStyle(Ink.detail).fixedSize(horizontal: false, vertical: true)
      }
      .padding(.horizontal, 12).padding(.vertical, 6)
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
      .modifier(BarPart(first: true, last: false))
      WithUnit(value, unit, tone: tone)
        .padding(.horizontal, 12)
        .frame(maxHeight: .infinity)
        .modifier(BarPart(first: false, last: true, tone: tone == .neutral ? nil : tone))
    }
    .frame(minHeight: 40)
    .fixedSize(horizontal: false, vertical: true)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Spoken.sentence([label, [Spoken.figure(value), unit].compactMap { $0 }.joined(separator: " ")]))
    .accessibilityAddTraits(.isStaticText)
  }
}

private struct BarPart: ViewModifier {
  let first: Bool
  let last: Bool
  var tone: Tone?
  @Environment(\.colorSchemeContrast) private var contrast

  func body(content: Content) -> some View {
    let shape = Joined.shape(first: first, last: last, outer: 14, inner: 5)
    if let tone {
      content.background { shape.fill(tone.wash) }.overlay { if let ink = tone.ink, contrast == .increased { shape.strokeBorder(ink, lineWidth: 1) } }
    } else {
      content.ground(.box, in: shape)
    }
  }
}

/// A line of a table with three or four columns: what it measures, and a column for each side. At the
/// accessibility sizes the label is over its figures.
public struct MeasureRow<Label: View, Columns: View>: View {
  private let label: Label
  private let isHead: Bool
  private let columns: Columns
  @Environment(\.dynamicTypeSize) private var size
  @ScaledMetric(relativeTo: .footnote) private var labels = 84.0

  /// The table's head: its columns stand over the others', and beside them is what they are compared for.
  public init(@ViewBuilder columns: () -> Columns, @ViewBuilder corner: () -> Label) {
    label = corner()
    isHead = true
    self.columns = columns()
  }

  public var body: some View {
    if size.isAccessibilitySize {
      VStack(alignment: .leading, spacing: 2) {
        label
        HStack(alignment: .top, spacing: Card.seam) { columns }
      }
      .padding(.vertical, 8)
    } else {
      HStack(alignment: isHead ? .top : .center, spacing: 8) {
        label.frame(width: labels, alignment: .leading)
        HStack(alignment: .top, spacing: Card.seam) { columns }.frame(maxWidth: .infinity)
      }
      .frame(minHeight: isHead ? 0 : 42)
    }
  }
}

/// What a line measures.
public struct MeasureLabel: View {
  let text: String
  public var body: some View { Text(text).textRole(.detail).foregroundStyle(Ink.detail).fixedSize(horizontal: false, vertical: true) }
}

extension MeasureRow where Label == MeasureLabel {
  public init(_ label: String, @ViewBuilder columns: () -> Columns) {
    self.label = MeasureLabel(text: label)
    isHead = false
    self.columns = columns()
  }
}
