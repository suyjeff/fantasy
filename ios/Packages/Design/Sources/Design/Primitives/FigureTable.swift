import SwiftUI

/// One of a table's figures. The unit is said once, in the header.
public struct FigureColumn<Row>: Identifiable {
  public let id: String
  let title: String
  let unit: String?
  let figure: (Row) -> String
  let tone: (Row) -> Tone

  public init(
    _ id: String, _ title: String, unit: String? = nil, tone: @escaping (Row) -> Tone = { _ in .neutral },
    figure: @escaping (Row) -> String
  ) {
    self.id = id
    self.title = title
    self.unit = unit
    self.tone = tone
    self.figure = figure
  }
}

/// A list of names with figures that line up: the first column, and one more that the header's menu swaps. With room for
/// every column it shows them all. At the accessibility sizes a row stacks, with the one figure the menu chose.
public struct FigureTable<Row: Identifiable, Lead: View>: View {
  private let rows: [Row]
  private let columns: [FigureColumn<Row>]
  @Binding private var chosen: String
  private let name: (Row) -> String
  private let detail: (Row) -> String?
  private let open: ((Row) -> Void)?
  private let lead: (Row) -> Lead

  @State private var width: CGFloat = 0
  @ScaledMetric(relativeTo: .body) private var columnWidth = 72.0
  @ScaledMetric(relativeTo: .body) private var nameWidth = 180.0
  @Environment(\.dynamicTypeSize) private var size

  /// `lead` goes before the name: an avatar, a rank. `open` makes each row a button.
  public init(
    _ rows: [Row], columns: [FigureColumn<Row>], chosen: Binding<String>, name: @escaping (Row) -> String,
    detail: @escaping (Row) -> String? = { _ in nil }, open: ((Row) -> Void)? = nil, @ViewBuilder lead: @escaping (Row) -> Lead
  ) {
    self.rows = rows
    self.columns = columns
    _chosen = chosen
    self.name = name
    self.detail = detail
    self.open = open
    self.lead = lead
  }

  public var body: some View {
    let shown = visible
    VStack(spacing: 0) {
      header(shown)
      ForEach(rows) { row in
        Divider()
        if let open {
          Button {
            open(row)
          } label: {
            line(row, shown)
          }
          .buttonStyle(.plain)
          .accessibilityLabel(sentence(row, shown))
        } else {
          line(row, shown)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(sentence(row, shown))
        }
      }
    }
    .frame(maxWidth: .infinity)
    .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
    .sensoryFeedback(.tick, trigger: chosen)
  }

  private var stacked: Bool { size.isAccessibilitySize }

  private var visible: [Int] {
    ColumnChoice.visible(
      total: columns.count, chosen: columns.firstIndex { $0.id == chosen } ?? 0, width: width, name: nameWidth,
      column: columnWidth, stacked: stacked)
  }

  private func header(_ shown: [Int]) -> some View {
    let choices = ColumnChoice.choices(total: columns.count, visible: shown, stacked: stacked)
    return HStack(alignment: .center, spacing: 0) {
      if !stacked { Spacer(minLength: 0) }
      ForEach(shown, id: \.self) { index in
        // The last figure showing is the one that changes.
        if index == shown.last, !choices.isEmpty {
          menu(index, choices)
        } else {
          heading(index, swaps: false).frame(width: columnWidth, alignment: .trailing)
        }
      }
      if stacked { Spacer(minLength: 0) }
    }
    .frame(minHeight: 44)
  }

  private func menu(_ index: Int, _ choices: [Int]) -> some View {
    Menu {
      Picker("Figure", selection: $chosen) {
        ForEach(choices, id: \.self) { choice in
          Text(columns[choice].title).tag(columns[choice].id)
        }
      }
    } label: {
      heading(index, swaps: true)
        .frame(width: stacked ? nil : columnWidth, alignment: .trailing)
        .frame(minHeight: 44)
        .contentShape(Rectangle())
    }
    .accessibilityLabel("Figure shown")
    .accessibilityValue(Spoken.sentence([columns[index].title, columns[index].unit]))
  }

  private func heading(_ index: Int, swaps: Bool) -> some View {
    VStack(alignment: stacked ? .leading : .trailing, spacing: 0) {
      HStack(spacing: 2) {
        Text(columns[index].title).lineLimit(1).minimumScaleFactor(0.7)
        if swaps { Image(systemName: "chevron.down").imageScale(.small) }
      }
      .toned(swaps ? .accent : .neutral, neutral: .ink(.detail))
      if let unit = columns[index].unit {
        Text(unit).lineLimit(1).minimumScaleFactor(0.7).foregroundStyle(Color.ink(.detail))
      }
    }
    .textRole(.rowDetail)
  }

  private func line(_ row: Row, _ shown: [Int]) -> some View {
    let layout = stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6)) : AnyLayout(HStackLayout(spacing: 0))
    return layout {
      HStack(spacing: 10) {
        lead(row)
        VStack(alignment: .leading, spacing: 1) {
          Text(name(row)).textRole(.rowName).multilineTextAlignment(.leading)
          if let detail = detail(row) {
            Text(detail).textRole(.rowDetail).foregroundStyle(Color.ink(.detail)).multilineTextAlignment(.leading)
          }
        }
        Spacer(minLength: 0)
      }
      ForEach(shown, id: \.self) { index in
        Text(columns[index].figure(row))
          .textRole(.rowFigure)
          .toned(columns[index].tone(row))
          .lineLimit(1)
          .minimumScaleFactor(0.7)
          .frame(width: stacked ? nil : columnWidth, alignment: .trailing)
      }
    }
    .padding(.vertical, 7)
    .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
    .contentShape(Rectangle())
  }

  /// "Rowan Ashby, running back, rating 81, scoring 118.4 pts/wk".
  private func sentence(_ row: Row, _ shown: [Int]) -> String {
    let figures = shown.map { index -> String in
      let column = columns[index]
      let parts = [column.title.lowercased(), Spoken.figure(column.figure(row)), column.unit]
      return parts.compactMap { $0 }.joined(separator: " ")
    }
    return Spoken.sentence([name(row), detail(row)] + figures)
  }
}

extension FigureTable where Lead == EmptyView {
  public init(
    _ rows: [Row], columns: [FigureColumn<Row>], chosen: Binding<String>, name: @escaping (Row) -> String,
    detail: @escaping (Row) -> String? = { _ in nil }, open: ((Row) -> Void)? = nil
  ) {
    self.init(rows, columns: columns, chosen: chosen, name: name, detail: detail, open: open) { _ in EmptyView() }
  }
}
