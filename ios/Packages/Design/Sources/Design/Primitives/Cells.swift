import SwiftUI

extension View {
  /// A box in a row of them, round where the row ends and nearly square where two meet.
  public func cell(first: Bool, last: Bool, radius: CGFloat = 16) -> some View {
    let (lead, trail) = (first ? radius : 5, last ? radius : 5)
    return ground(
      .box, in: UnevenRoundedRectangle(topLeadingRadius: lead, bottomLeadingRadius: lead, bottomTrailingRadius: trail, topTrailingRadius: trail, style: .continuous))
  }
}

/// A few figures side by side, each over what it is. One over another at the accessibility sizes.
public struct StatCells: View {
  private let items: [StatItem]
  @Environment(\.dynamicTypeSize) private var size

  public init(_ items: [StatItem]) { self.items = items }

  public var body: some View {
    let stacked = size.isAccessibilitySize
    let layout = stacked ? AnyLayout(VStackLayout(spacing: Card.seam)) : AnyLayout(HStackLayout(spacing: Card.seam))
    layout {
      ForEach(Array(items.enumerated()), id: \.offset) { index, item in
        VStack(alignment: .leading, spacing: 2) {
          HStack(alignment: .firstTextBaseline, spacing: 4) {
            Text(item.value).textRole(.lead).toned(item.tone).contentTransition(.numericText()).minimumScaleFactor(0.7)
            if let unit = item.unit { Text(unit).textRole(.unit).foregroundStyle(Ink.detail) }
          }
          .lineLimit(1)
          Text(item.label).textRole(.unit).foregroundStyle(Ink.detail).fixedSize(horizontal: false, vertical: true)
          if let note = item.note { written(note).fixedSize(horizontal: false, vertical: true) }
        }
        .multilineTextAlignment(.leading)
        .padding(.horizontal, 12)
        .padding(.vertical, 11)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .cell(first: stacked || index == 0, last: stacked || index == items.count - 1, radius: 20)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(item.spoken)
        .accessibilityAddTraits(.isStaticText)
        .accessibilityIdentifier(item.id ?? "")
      }
    }
    .fixedSize(horizontal: false, vertical: true)
  }

  @ViewBuilder private func written(_ note: StatItem.Note) -> some View {
    switch note {
    case .versus(let change, let tone, let reference): ProseText([.figure(change, tone), .words(" vs \(reference)")])
    case .badge(let text, let tone): Text(text).textRole(.pill).toned(tone)
    case .plain(let text): Text(text).textRole(.unit).foregroundStyle(Ink.detail)
    }
  }
}

/// A figure as large as a score, and beside it what it counts and how it compares.
public struct BigFigure<Under: View>: View {
  private let value: String
  private let unit: String
  private let under: Under

  public init(_ value: String, _ unit: String, @ViewBuilder under: () -> Under = { EmptyView() }) {
    self.value = value
    self.unit = unit
    self.under = under()
  }

  public var body: some View {
    HStack(alignment: .center, spacing: 12) {
      Text(value).textRole(.score, weight: .medium).lineLimit(1).contentTransition(.numericText()).fixedSize()
      VStack(alignment: .leading, spacing: 0) {
        Text(unit).textRole(.compact)
        under
      }
      .fixedSize(horizontal: false, vertical: true)
    }
    .accessibilityElement(children: .combine)
  }
}

/// A week still to come: whom he plays, and what he is projected for.
public struct WeekTile: Identifiable, Hashable, Sendable {
  public let week: Int
  /// The NFL team, or nil in his bye.
  public let opponent: String?
  public let figure: String
  public let spoken: String
  public var id: Int { week }

  public init(week: Int, opponent: String?, figure: String, spoken: String) {
    self.week = week
    self.opponent = opponent
    self.figure = figure
    self.spoken = spoken
  }
}

/// The weeks left, in groups with a name over each. More than fit scroll sideways.
public struct WeekTiles: View {
  public struct Group: Identifiable, Hashable, Sendable {
    let title: String
    let weeks: [WeekTile]
    public var id: String { title }

    public init(_ title: String, _ weeks: [WeekTile]) {
      self.title = title
      self.weeks = weeks
    }
  }

  private let groups: [Group]
  @ScaledMetric(relativeTo: .footnote) private var scale = 1.0

  public init(_ groups: [Group]) { self.groups = groups.filter { !$0.weeks.isEmpty } }

  public var body: some View {
    ViewThatFits(in: .horizontal) {
      strip
      ScrollView(.horizontal) { strip }.scrollIndicators(.hidden).scrollClipDisabled()
    }
  }

  private var count: Int { groups.reduce(0) { $0 + $1.weeks.count } }
  private var isTight: Bool { count > 5 }

  private var strip: some View {
    HStack(alignment: .top, spacing: 10) {
      ForEach(groups) { group in
        VStack(alignment: .leading, spacing: 6) {
          Text(group.title).textRole(.pill, weight: .regular).foregroundStyle(Ink.detail).fixedSize().accessibilityAddTraits(.isHeader)
          HStack(spacing: Card.seam) {
            ForEach(Array(group.weeks.enumerated()), id: \.element.id) { index, week in
              tile(week).cell(first: index == 0, last: index == group.weeks.count - 1)
            }
          }
        }
      }
    }
  }

  private func tile(_ week: WeekTile) -> some View {
    VStack(spacing: 6) {
      Text(isTight ? "\(week.week)" : "Week \(week.week)").textRole(.unit).foregroundStyle(Ink.detail)
      if let opponent = week.opponent {
        TeamDisc(opponent, size: isTight ? 34 : 42)
      } else {
        Text("Bye").textRole(.unit).foregroundStyle(Ink.detail).frame(height: (isTight ? 34 : 42) * scale)
      }
      Text(week.figure).textRole(isTight ? .detailFigure : .figure)
    }
    .lineLimit(1)
    .padding(.vertical, 9)
    .frame(minWidth: (isTight ? 41 : 58) * scale, maxWidth: .infinity)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(week.spoken)
  }
}

/// Where a list divides: those above it are in.
public struct Cutoff: View {
  private let text: String

  public init(_ text: String) { self.text = text }

  public var body: some View {
    HStack(spacing: 10) {
      line
      Text(text).textRole(.pill).lineLimit(1).fixedSize()
      line
    }
    .foregroundStyle(Ink.accent)
    .frame(minHeight: 32)
    .accessibilityElement(children: .combine)
  }

  private var line: some View {
    Wave().stroke(style: StrokeStyle(lineWidth: 1.8, lineCap: .round)).frame(maxWidth: .infinity).frame(height: 3.5).padding(.horizontal, 1)
  }
}

/// Whole waves, about 56 points each, so both ends rest on the middle.
private struct Wave: Shape {
  func path(in rect: CGRect) -> Path {
    let half = rect.width / CGFloat(Swift.max(1, Int((rect.width / 56).rounded())) * 2)
    return Path { path in
      path.move(to: CGPoint(x: rect.minX, y: rect.midY))
      var (x, up) = (rect.minX, true)
      while x < rect.maxX - 0.5 {
        path.addQuadCurve(to: CGPoint(x: x + half, y: rect.midY), control: CGPoint(x: x + half / 2, y: up ? rect.minY - rect.height / 2 : rect.maxY + rect.height / 2))
        (x, up) = (x + half, !up)
      }
    }
  }
}
