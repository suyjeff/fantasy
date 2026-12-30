import SwiftUI

extension View {
  /// A box in a row of them, round where the row ends and nearly square where two meet.
  public func cell(first: Bool, last: Bool, radius: CGFloat = 16) -> some View {
    ground(.box, in: Joined.shape(first: first, last: last, outer: radius, inner: 5))
  }
}

/// One of several shapes joined into one: round where the whole ends, nearly square where two meet, and its words at the whole's
/// own edges. The first starts at the left, the last ends at the right, and one between them is centered.
public enum Joined {
  public static func edge(_ index: Int, of count: Int, stacked: Bool = false) -> HorizontalAlignment {
    stacked || index == 0 ? .leading : index == count - 1 ? .trailing : .center
  }

  public static func lines(_ edge: HorizontalAlignment) -> TextAlignment { edge == .trailing ? .trailing : edge == .center ? .center : .leading }

  public static func shape(first: Bool, last: Bool, stacked: Bool = false, outer: CGFloat, inner: CGFloat) -> UnevenRoundedRectangle {
    let (start, end) = (first ? outer : inner, last ? outer : inner)
    return UnevenRoundedRectangle(
      topLeadingRadius: start, bottomLeadingRadius: stacked ? end : start, bottomTrailingRadius: end, topTrailingRadius: stacked ? start : end, style: .continuous)
  }
}

/// A few figures side by side, each over what it is. On a hero each has a box; on a card they stand on the card itself, which
/// is box enough, unless they are ways a thing can go or parts of a whole, `nested`. There a gain, a loss and next to no change
/// each have a colour and a mark.
/// The first and the last read from their own edges, as a `Pair`'s sides do. One over another at the accessibility sizes.
public struct StatCells: View {
  private let items: [StatItem]
  private let nested: Bool
  @Environment(\.dynamicTypeSize) private var size
  @Environment(\.ground) private var ground

  public init(_ items: [StatItem], nested: Bool = false) { (self.items, self.nested) = (items, nested) }

  public var body: some View {
    let (stacked, boxed) = (size.isAccessibilitySize, nested || ground != .panel)
    let gap = boxed ? Card.seam : 12
    let layout = stacked ? AnyLayout(VStackLayout(spacing: gap)) : AnyLayout(HStackLayout(spacing: gap))
    layout {
      ForEach(Array(items.enumerated()), id: \.offset) { index, item in
        let (ink, fill) = nested ? Self.colors(item.tone) : (.words, .box), colored = fill != .box
        let edge = Joined.edge(index, of: items.count, stacked: stacked)
        VStack(alignment: edge, spacing: 2) {
          HStack(alignment: .firstTextBaseline, spacing: 4) {
            if colored {
              if item.tone == .warn { IconImage(.even, size: 15, relativeTo: .footnote) } else { Caret(up: item.tone == .pos) }
            }
            Text(item.value).textRole(.large).toned(colored ? .neutral : item.tone, neutral: ink).contentTransition(.numericText()).minimumScaleFactor(0.7)
            if let unit = item.unit { Text(unit).textRole(.detail).foregroundStyle(Ink.detail) }
          }
          .lineLimit(1)
          Text(item.label).textRole(.detail).foregroundStyle(colored ? ink : .detail).fixedSize(horizontal: false, vertical: true)
          if let note = item.note { written(note).fixedSize(horizontal: false, vertical: true) }
        }
        .multilineTextAlignment(Joined.lines(edge))
        .padding(.horizontal, boxed ? 14 : 0)
        .padding(.vertical, boxed ? 12 : 0)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: Alignment(horizontal: edge, vertical: .top))
        .foregroundStyle(ink)
        .modifier(Boxed(fill: boxed ? fill : nil, first: stacked || index == 0, last: stacked || index == items.count - 1))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(item.spoken)
        .accessibilityAddTraits(.isStaticText)
        .accessibilityIdentifier(item.id ?? "")
      }
    }
    .fixedSize(horizontal: false, vertical: true)
  }

  private struct Boxed: ViewModifier {
    let fill: Ink?
    let first: Bool
    let last: Bool
    @Environment(\.colorSchemeContrast) private var contrast

    func body(content: Content) -> some View {
      if let fill, fill != .box {
        let shape = Joined.shape(first: first, last: last, outer: 20, inner: 5)
        content.background(fill, in: shape).overlay { if contrast == .increased { shape.strokeBorder(lineWidth: 1) } }
      } else if fill != nil {
        content.cell(first: first, last: last, radius: 20)
      } else {
        content
      }
    }
  }

  private static func colors(_ tone: Tone) -> (Ink, Ink) {
    switch tone {
    case .pos: (.gain, .gainFill)
    case .neg: (.loss, .lossFill)
    case .warn: (.caution, .cautionFill)
    case .neutral, .accent: (.words, .box)
    }
  }

  @ViewBuilder private func written(_ note: StatItem.Note) -> some View {
    switch note {
    case .versus(let change, let tone, let reference): ProseText([.figure(change, tone), .words(" vs \(reference)")])
    case .badge(let text, let tone): Text(text).textRole(.label).toned(tone)
    case .plain(let text): Text(text).textRole(.detail).foregroundStyle(Ink.detail)
    }
  }
}

/// The figure a card is about, and after it on the same line what it counts and how it compares.
public struct BigFigure: View {
  private let value: String
  private let about: [ProseText.Part]

  public init(_ value: String, _ about: [ProseText.Part]) {
    self.value = value
    self.about = about
  }

  public var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 8) {
      Text(value).textRole(.large).lineLimit(1).contentTransition(.numericText()).fixedSize()
      ProseText(about)
    }
    .accessibilityElement(children: .combine)
  }
}

/// Two or three figures that are the answer to the page's question, joined, each in its own colour. The last ends at its own end, as
/// the second side of a `Pair` does.
public struct FigureTiles: View {
  private let items: [StatItem]
  @Environment(\.dynamicTypeSize) private var size
  @Environment(\.colorSchemeContrast) private var contrast

  public init(_ items: [StatItem]) { self.items = items }

  public var body: some View {
    let stacked = size.isAccessibilitySize
    let layout = stacked ? AnyLayout(VStackLayout(spacing: Card.seam)) : AnyLayout(HStackLayout(spacing: Card.seam))
    layout {
      ForEach(Array(items.enumerated()), id: \.element) { index, item in
        let (ink, fill): (Ink, Ink) = item.tone == .pos ? (.gain, .gainFill) : item.tone == .neg ? (.loss, .lossFill) : (.words, .panel)
        let side = Joined.edge(index, of: items.count, stacked: stacked)
        let shape = Joined.shape(first: index == 0, last: index == items.count - 1, stacked: stacked, outer: 28, inner: 8)
        VStack(alignment: side, spacing: 0) {
          Text(item.value).textRole(.large).lineLimit(1).minimumScaleFactor(0.7).contentTransition(.numericText())
          Text(item.label).textRole(.label)
        }
        .multilineTextAlignment(Joined.lines(side))
        .foregroundStyle(ink)
        .frame(maxWidth: .infinity, alignment: Alignment(horizontal: side, vertical: .center))
        .padding(.horizontal, 20)
        .padding(.vertical, 14)
        .background(fill, in: shape)
        .overlay { if contrast == .increased { shape.strokeBorder(ink, lineWidth: 1) } }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(item.spoken)
        .accessibilityAddTraits(.isStaticText)
      }
    }
    .padding(.horizontal, Card.margin)
    .padding(.bottom, Card.gap)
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

/// The weeks left, each in the colours of the team he plays, with its jersey with the week for its number. On a card, as wide as it: more than fit
/// scroll sideways as far as its edges.
public struct WeekTiles: View {
  private let weeks: [WeekTile]
  @ScaledMetric(relativeTo: .footnote) private var scale = 1.0

  public init(_ weeks: [WeekTile]) { self.weeks = weeks }

  public var body: some View {
    ViewThatFits(in: .horizontal) {
      strip
      ScrollView(.horizontal) { strip }.scrollIndicators(.hidden).contentMargins(.horizontal, Card.inset, for: .scrollContent).padding(.horizontal, -Card.inset)
    }
  }

  private var strip: some View { HStack(spacing: 8) { ForEach(weeks) { tile($0) } } }

  private func tile(_ week: WeekTile) -> some View {
    VStack(spacing: 6) {
      Jersey(week.opponent, number: "\(week.week)", size: 34).grows()
      Text(week.opponent ?? "Bye").textRole(.detail)
      // Allo's, as the number on the jersey is.
      Text(week.figure).textRole(.title)
    }
    .lineLimit(1)
    .foregroundStyle(Ink.words)
    .padding(.vertical, 14)
    .padding(.horizontal, 6)
    .frame(minWidth: 57 * scale, maxWidth: .infinity)
    .modifier(InTeamColors(team: week.opponent))
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(week.spoken)
  }
}

private struct InTeamColors: ViewModifier {
  let team: String?

  func body(content: Content) -> some View {
    let shape = RoundedRectangle(cornerRadius: 20, style: .continuous)
    if let team { content.ground(.hero, in: shape).themed(.team(team)) } else { content.ground(.box, in: shape) }
  }
}

/// Where a list divides: those above it are in.
public struct Cutoff: View {
  private let text: String

  public init(_ text: String) { self.text = text }

  public var body: some View {
    // Words too long for one line at the largest type go under the wave, or they would push the whole page past the screen.
    ViewThatFits(in: .horizontal) {
      HStack(spacing: 10) {
        line
        Text(text).textRole(.label).lineLimit(1).fixedSize()
        line
      }
      VStack(spacing: 6) {
        line
        Text(text).textRole(.label).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
      }
    }
    .foregroundStyle(Ink.detail)
    .frame(minHeight: 32)
    .accessibilityElement(children: .combine)
  }

  private var line: some View {
    Wave().stroke(style: StrokeStyle(lineWidth: 1.8, lineCap: .round)).frame(maxWidth: .infinity).frame(height: 3.5).padding(.horizontal, 1)
  }
}

/// Whole waves, about 56 points each, so both ends rest on the middle.
struct Wave: Shape {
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
