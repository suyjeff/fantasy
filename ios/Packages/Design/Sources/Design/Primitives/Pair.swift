import SwiftUI

/// Which of a `Pair`'s sides. Inside it, the enum would carry its type, and a call could not be worked out from its closure.
public enum PairPlace: Sendable { case first, second }

/// What stands between a pair.
public enum PairMark: Sendable {
  case versus, swap, icon(Icon), none

  func side(small: Bool) -> CGFloat {
    switch self {
    case .versus: small ? 26 : 34
    case .none: 0
    default: 34
    }
  }
}

/// Two things against each other: halves of one shape, with a mark where they meet. At the accessibility sizes one is over
/// the other.
public struct Pair<Side: View>: View {
  public enum Size: Sendable {
    /// On a card, as wide as it.
    case full
    /// On the page by itself.
    case small
    /// On a card, as wide as it, one of several.
    case condensed
    /// Among a card's own rows.
    case inset

    var outer: CGFloat { switch self { case .full: 28; case .small: 24; case .condensed: 20; case .inset: 16 } }
    var inner: CGFloat { self == .inset ? 5 : 8 }
    var gap: CGFloat { self == .full || self == .condensed ? 4 : 6 }
    var padding: CGFloat { switch self { case .full: 16; case .small, .condensed: 14; case .inset: 12 } }
    var ground: Ground { self == .small ? .panel : .box }
  }

  private let size: Size
  private let mine: PairPlace?
  private let mark: PairMark
  private let themes: (Theme, Theme)?
  private let side: (PairPlace) -> Side
  @Environment(\.dynamicTypeSize) private var type

  /// `mine` is the side that is filled. With `themes` both are, each in its own: two NFL teams.
  public init(_ size: Size, mine: PairPlace? = nil, mark: PairMark = .versus, themes: (Theme, Theme)? = nil, @ViewBuilder side: @escaping (PairPlace) -> Side) {
    self.size = size
    self.mine = mine
    self.mark = mark
    self.themes = themes
    self.side = side
  }

  public var body: some View {
    let stacked = type.isAccessibilitySize
    let layout = stacked ? AnyLayout(VStackLayout(spacing: size.gap)) : AnyLayout(HStackLayout(spacing: size.gap))
    layout {
      half(.first, stacked)
        // On the seam, however tall each side is.
        .overlay(alignment: stacked ? .bottom : .trailing) {
          PairMiddle(mark: mark, isSmall: isSmall, isStacked: stacked).offset(x: stacked ? 0 : (middle + size.gap) / 2, y: stacked ? (middle + size.gap) / 2 : 0)
        }
        .zIndex(1)
      half(.second, stacked)
    }
    .fixedSize(horizontal: false, vertical: true)
  }

  private var isSmall: Bool { size == .small || size == .condensed }
  private var middle: CGFloat { mark.side(small: isSmall) }

  @ViewBuilder private func half(_ place: PairPlace, _ stacked: Bool) -> some View {
    if let themes { filled(place, stacked).themed(place == .first ? themes.0 : themes.1) } else { filled(place, stacked) }
  }

  private func filled(_ place: PairPlace, _ stacked: Bool) -> some View {
    let trails = place == .second && size != .inset && !stacked
    let (out, seam) = (size.outer, size.inner)
    let first = place == .first
    return VStack(alignment: trails ? .trailing : .leading, spacing: 0) { side(place) }
      .multilineTextAlignment(trails ? .trailing : .leading)
      .environment(\.trails, trails)
      .padding(size.padding)
      // Clear of the mark, which is over the end of one side and the start of the other.
      .padding(first ? .trailing : .leading, size == .inset && !stacked && middle > 0 ? 8 : 0)
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: trails ? .topTrailing : .topLeading)
      .ground(
        mine == place || themes != nil ? .hero : size.ground,
        in: UnevenRoundedRectangle(
          topLeadingRadius: first ? out : seam, bottomLeadingRadius: first != stacked ? out : seam, bottomTrailingRadius: first ? seam : out,
          topTrailingRadius: first == stacked ? out : seam, style: .continuous))
  }
}

private struct TrailsKey: EnvironmentKey { static let defaultValue = false }
extension EnvironmentValues {
  /// The right side of a pair, which reads from its outer edge in.
  public internal(set) var trails: Bool {
    get { self[TrailsKey.self] }
    set { self[TrailsKey.self] = newValue }
  }
}

/// A row that starts at a pair's outer edge, whichever side it is on.
public struct Outward<Content: View>: View {
  private let spacing: CGFloat
  private let alignment: VerticalAlignment
  private let content: Content
  @Environment(\.trails) private var trails
  @Environment(\.layoutDirection) private var direction

  public init(alignment: VerticalAlignment = .center, spacing: CGFloat = 8, @ViewBuilder content: () -> Content) {
    self.alignment = alignment
    self.spacing = spacing
    self.content = content()
  }

  public var body: some View {
    HStack(alignment: alignment, spacing: spacing) { content.environment(\.layoutDirection, direction) }
      .environment(\.layoutDirection, trails ? direction == .leftToRight ? .rightToLeft : .leftToRight : direction)
  }
}

private struct PairMiddle: View {
  let mark: PairMark
  let isSmall: Bool
  let isStacked: Bool

  var body: some View {
    Group {
      switch mark {
      case .versus: circle { Text("vs").lettering(isSmall ? 12 : 14) }
      case .swap: circle { IconImage(.swap, size: 18).rotationEffect(.degrees(isStacked ? 0 : 90)) }
      case .icon(let icon): circle { IconImage(icon, size: 18).foregroundStyle(Ink.accent) }
      case .none: EmptyView()
      }
    }
    .dynamicTypeSize(...DynamicTypeSize.large)
    .allowsHitTesting(false)
    .accessibilityHidden(true)
  }

  private func circle(@ViewBuilder _ content: () -> some View) -> some View {
    let size = mark.side(small: isSmall)
    return content().foregroundStyle(Ink.detail).frame(width: size, height: size).background { Circle().fill(Behind()) }
  }
}

/// One side of a matchup, as it is written.
public struct ScoreSide: Sendable {
  public var id: String
  public var name: String
  public var picture: URL?
  public var mine: Bool
  public var score: String
  public var kind: ScoreKind
  /// "3 playing", "2 to play".
  public var state: String?
  public var isPlaying: Bool
  /// Where a live score is heading.
  public var expected: String?
  public var odds: String?
  public var chance: Double?

  public init(
    id: String, name: String, picture: URL?, mine: Bool, score: String, kind: ScoreKind, state: String? = nil, isPlaying: Bool = false, expected: String? = nil,
    odds: String? = nil, chance: Double? = nil
  ) {
    (self.id, self.name, self.picture, self.mine, self.score, self.kind) = (id, name, picture, mine, score, kind)
    (self.state, self.isPlaying, self.expected, self.odds, self.chance) = (state, isPlaying, expected, odds, chance)
  }

  public var spoken: String {
    Spoken.sentence([name, kind.spoken(score), state, expected.map { "heading for \(Spoken.figure($0))" }, odds.map { "\(Spoken.figure($0)) to win" }])
  }
}

/// A matchup: the two scores on one card with their win odds, the same closer together where there are several, or only the
/// scores on the page.
public struct ScorePair: View {
  private let first: ScoreSide
  private let second: ScoreSide
  private let isSmall: Bool

  public init(_ first: ScoreSide, _ second: ScoreSide, small: Bool = false) {
    self.first = first
    self.second = second
    isSmall = small
  }

  public var body: some View {
    if isSmall, first.odds == nil {
      Pair(.small, mine: mine) { SmallHalf(side: $0 == .first ? first : second) }
    } else {
      VStack(spacing: 0) {
        if isSmall {
          Pair(.condensed, mine: mine) { SmallHalf(side: $0 == .first ? first : second) }
        } else {
          Pair(.full, mine: mine) { FullHalf(side: $0 == .first ? first : second) }
        }
        if let a = first.odds, let b = second.odds {
          HStack(spacing: 12) {
            Text(a).fixedSize()
            OddsBar(first.chance, mine: mine)
            Text(b).fixedSize()
          }
          .textRole(isSmall ? .smallFigure : .figure)
          .lineLimit(1)
          .fixedSize(horizontal: false, vertical: true)
          .padding(.horizontal, 14)
          .frame(minHeight: isSmall ? 36 : 46)
        } else {
          Color.clear.frame(height: 8)
        }
      }
      .padding([.horizontal, .top], isSmall ? 6 : 8)
      .ground(.panel, in: isSmall ? RoundedRectangle(cornerRadius: 26, style: .continuous) : Card.shape)
    }
  }

  private var mine: PairPlace? { first.mine ? .first : second.mine ? .second : nil }
}

private struct FullHalf: View {
  let side: ScoreSide
  @Environment(\.dynamicTypeSize) private var size
  @ScaledMetric(relativeTo: .footnote) private var names = 40.0

  var body: some View {
    let big = size.isAccessibilitySize
    Outward {
      CrestPicture(side.picture, name: side.name, id: side.id, size: 36)
      Text(side.name).textRole(.label).nameLines(side.name, big ? 4 : 2).minimumScaleFactor(0.8)
    }
    // As tall for a long name as for a short one, so the two scores stand level.
    .frame(height: big ? nil : names)
    Text(side.score)
      .textRole(.hero, quiet: side.kind == .projected)
      .foregroundStyle(side.kind == .projected ? Ink.detail : Ink.words)
      .contentTransition(.numericText())
      .lineLimit(1).minimumScaleFactor(0.6)
      .padding(.top, 8)
    if side.state != nil || side.expected != nil {
      // Both at the outer edge: across the seam from each other, two projections read as one figure.
      ViewThatFits(in: .horizontal) {
        Outward(spacing: 10) { expected; state }
        state
      }
      .foregroundStyle(Ink.detail)
    }
  }

  @ViewBuilder private var state: some View {
    if let state = side.state {
      Outward(spacing: 5) {
        if side.isPlaying { LiveDot() }
        Text(state).textRole(.detail)
      }
      .lineLimit(1)
      .fixedSize()
    }
  }
  @ViewBuilder private var expected: some View {
    if let expected = side.expected { Text(expected).textRole(.smallFigure, quiet: true).fixedSize() }
  }
}

private struct SmallHalf: View {
  let side: ScoreSide
  @Environment(\.dynamicTypeSize) private var size
  @ScaledMetric(relativeTo: .footnote) private var names = 36.0

  var body: some View {
    let big = size.isAccessibilitySize
    Outward(spacing: 7) {
      CrestPicture(side.picture, name: side.name, id: side.id, size: 24)
      Text(side.name).textRole(.label).nameLines(side.name, big ? 4 : 2).minimumScaleFactor(0.8)
    }
    .frame(height: big ? nil : names)
    Outward(alignment: .firstTextBaseline) {
      Text(side.score)
        .textRole(.large, quiet: side.kind == .projected)
        .foregroundStyle(side.kind == .projected ? Ink.detail : Ink.words)
        .contentTransition(.numericText())
      if let expected = side.expected { Text(expected).textRole(.smallFigure, quiet: true).foregroundStyle(Ink.detail) }
    }
    .lineLimit(1)
    .padding(.top, 4)
    if let state = side.state {
      Outward(spacing: 5) {
        if side.isPlaying { LiveDot() }
        Text(state).textRole(.detail).foregroundStyle(Ink.detail).lineLimit(1)
      }
    }
  }
}

/// Two sides' chances as one bar, yours in your colour. The figures stand beside it.
public struct OddsBar: View {
  private let chance: Double?
  private let mine: PairPlace?

  public init(_ chance: Double?, mine: PairPlace?) {
    self.chance = chance
    self.mine = mine
  }

  public var body: some View {
    GeometryReader { space in
      let sides = MeterMath.sides(chance ?? 0.5, length: space.size.width, gap: 3, thickness: 10)
      HStack(spacing: 0) {
        Capsule().fill(style(.first)).frame(width: sides.first)
        Spacer(minLength: 0)
        Capsule().fill(style(.second)).frame(width: sides.second)
      }
    }
    .frame(height: 10)
    .motion(.settle, value: chance)
    .accessibilityHidden(true)
  }

  private func style(_ place: PairPlace) -> AnyShapeStyle {
    mine == place ? AnyShapeStyle(Ink.hero) : AnyShapeStyle(Ink.words.opacity(mine == nil && place == .first ? 0.6 : 0.26))
  }
}

/// A bar filled to a share of its track. The figure stands beside it, so VoiceOver skips it.
public struct Meter: View {
  private let share: Double
  private let ink: Ink?

  /// Without an ink it is as quiet as a second line.
  public init(_ value: Double, of max: Double, ink: Ink? = nil) {
    share = MeterMath.share(value, of: max)
    self.ink = ink
  }

  public var body: some View {
    GeometryReader { space in
      ZStack(alignment: .leading) {
        Capsule().fill(Ink.words.opacity(0.13))
        Capsule().fill(ink.map { AnyShapeStyle($0) } ?? AnyShapeStyle(Ink.words.opacity(0.55))).frame(width: Swift.max(share > 0 ? 5 : 0, space.size.width * share))
      }
    }
    .frame(height: 5)
    .motion(.settle, value: share)
    .accessibilityHidden(true)
  }
}

/// Something is on now.
public struct LiveDot: View {
  @ScaledMetric(relativeTo: .body) private var size = 7.0

  public init() {}

  public var body: some View { Circle().fill(Ink.up).frame(width: size, height: size).accessibilityHidden(true) }
}
