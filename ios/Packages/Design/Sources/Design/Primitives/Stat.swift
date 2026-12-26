import SwiftUI

/// A headline figure as a tile: label, value, and at most one note.
public struct Stat: View {
  private let item: StatItem

  public init(_ item: StatItem) {
    self.item = item
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: 3) {
      Text(item.label).textRole(.rowDetail).foregroundStyle(Color.ink(.detail))
      HStack(alignment: .firstTextBaseline, spacing: 4) {
        Text(item.value).textRole(.statFigure).toned(item.tone).lineLimit(1).minimumScaleFactor(0.5)
        if let unit = item.unit { Text(unit).textRole(.rowDetail).foregroundStyle(Color.ink(.detail)) }
      }
      if let note = item.note {
        switch note {
        case .versus(let change, let tone, let reference): Versus(change, tone, reference)
        case .badge(let text, let tone): Tag(text, tone: tone)
        case .plain(let text): Text(text).textRole(.rowDetail).foregroundStyle(Color.ink(.detail))
        }
      }
      if let share = item.share {
        Meter(share, of: 1).frame(maxWidth: 120)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(item.spoken)
  }
}

/// Tiles two across with hairlines between, or one across at the accessibility sizes.
public struct StatGrid: View {
  private let items: [StatItem]
  @Environment(\.dynamicTypeSize) private var size

  public init(_ items: [StatItem]) {
    self.items = items
  }

  public var body: some View {
    let rows = inRows(items, of: size.isAccessibilitySize ? 1 : 2)
    VStack(spacing: 0) {
      ForEach(Array(rows.enumerated()), id: \.offset) { index, row in
        if index > 0 { Divider() }
        HStack(alignment: .top, spacing: 12) {
          ForEach(Array(row.enumerated()), id: \.offset) { place, item in
            if place > 0 { Divider() }
            Stat(item).padding(.vertical, 10)
          }
        }
        .fixedSize(horizontal: false, vertical: true)
      }
    }
  }
}
