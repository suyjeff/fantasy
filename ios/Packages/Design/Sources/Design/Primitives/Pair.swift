import SwiftUI

/// Which of a `Pair`'s sides. Inside it, the enum would carry its type, and a call could not be worked out from its closure.
public enum PairPlace: Sendable { case first, second }

/// What stands between a pair.
public enum PairMark: Sendable {
  case versus, swap, none
  /// In gold, for a game that wins it all.
  case gold(Icon)

  func side(small: Bool) -> CGFloat {
    switch self {
    case .versus: small ? 26 : 34
    case .none: 0
    case .gold: 38
    case .swap: 34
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
    /// On the page by itself, as round and as roomy as the cards under it.
    case card
    /// One card on the page with a side at each edge and the mark between them.
    case open

    var outer: CGFloat { switch self { case .full: 28; case .small: 24; case .condensed: 20; case .inset: 16; case .card, .open: Card.radius } }
    var inner: CGFloat { self == .inset ? 5 : 8 }
    var gap: CGFloat { switch self { case .full, .condensed, .card: 4; case .small, .inset: 6; case .open: 12 } }
    var padding: CGFloat { switch self { case .full, .inset: 16; case .small, .condensed: 14; case .card: Card.inset; case .open: 0 } }
    var ground: Ground { self == .small || self == .card ? .panel : .box }
  }

  private let size: Size
  private let mine: PairPlace?
  private let mark: PairMark
  private let themes: (Theme, Theme)?
  private let isMatchup: Bool
  private let side: (PairPlace) -> Side
  @Environment(\.dynamicTypeSize) private var type

  /// `mine` is the side that is filled, and in a `matchup` the other is too, in the colour of the team against you. With
  /// `themes` both are, each in its own: two NFL teams.
  public init(_ size: Size, mine: PairPlace? = nil, mark: PairMark = .versus, themes: (Theme, Theme)? = nil, matchup: Bool = false, @ViewBuilder side: @escaping (PairPlace) -> Side) {
    self.size = size
    self.mine = mine
    self.mark = mark
    self.themes = themes
    isMatchup = matchup
    self.side = side
  }

  public var body: some View {
    if size == .open { sides.padding(Card.inset).ground(.panel, in: Card.shape) } else { sides }
  }

  @ViewBuilder private var sides: some View {
    let stacked = type.isAccessibilitySize
    let layout = stacked ? AnyLayout(VStackLayout(spacing: size.gap)) : AnyLayout(HStackLayout(spacing: size.gap))
    layout {
      if size == .open {
        side(.first, stacked)
        PairMiddle(mark: mark, isSmall: false, isStacked: stacked)
        side(.second, stacked)
      } else {
        half(.first, stacked)
          // On the seam, however tall each side is.
          .overlay(alignment: stacked ? .bottom : .trailing) {
            PairMiddle(mark: mark, isSmall: isSmall, isStacked: stacked).offset(x: stacked ? 0 : (middle + size.gap) / 2, y: stacked ? (middle + size.gap) / 2 : 0)
          }
          .zIndex(1)
        half(.second, stacked)
      }
    }
    .fixedSize(horizontal: false, vertical: true)
  }

  private var isSmall: Bool { size == .small || size == .condensed }
  private var middle: CGFloat { mark.side(small: isSmall) }

  @ViewBuilder private func half(_ place: PairPlace, _ stacked: Bool) -> some View {
    if let themes { filled(place, stacked).themed(place == .first ? themes.0 : themes.1) } else { filled(place, stacked) }
  }

  /// The second reads from its outer edge in, unless it is under the first.
  private func side(_ place: PairPlace, _ stacked: Bool) -> some View {
    let trails = place == .second && !stacked
    return VStack(alignment: trails ? .trailing : .leading, spacing: 0) { side(place) }
      .multilineTextAlignment(trails ? .trailing : .leading)
      .environment(\.trails, trails)
      .padding(size.padding)
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: trails ? .topTrailing : .topLeading)
  }

  private func filled(_ place: PairPlace, _ stacked: Bool) -> some View {
    let (out, seam) = (size.outer, size.inner)
    let first = place == .first
    return side(place, stacked)
      .ground(
        mine == place || themes != nil ? .hero : isMatchup && mine != nil ? .rival : size.ground,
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
      case .gold(let icon):
        circle { IconImage(icon, size: 18).centered().foregroundStyle(Ink.warn).frame(width: 32, height: 32).background(Ink.gold.opacity(0.2), in: .circle) }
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
  /// Once it is over.
  public var won: Bool
  /// Where a live score is heading.
  public var expected: String?
  public var odds: String?
  public var chance: Double?

  public init(
    id: String, name: String, picture: URL?, mine: Bool, score: String, kind: ScoreKind, won: Bool = false, expected: String? = nil, odds: String? = nil, chance: Double? = nil
  ) {
    (self.id, self.name, self.picture, self.mine, self.score, self.kind) = (id, name, picture, mine, score, kind)
    (self.won, self.expected, self.odds, self.chance) = (won, expected, odds, chance)
  }

  public var spoken: String {
    Spoken.sentence([name, kind.spoken(score), won ? "won" : nil, expected.map { "heading for \(Spoken.figure($0))" }, odds.map { "\(Spoken.figure($0)) to win" }])
  }
}

/// A matchup: the two scores on one card with their win odds, or "Final" where it is over, and the same closer together where
/// there are several.
public struct ScorePair: View {
  private let first: ScoreSide
  private let second: ScoreSide
  private let isSmall: Bool
  private let isTitled: Bool
  private let round: String?

  /// `titled` is for those under a title that says they are over. `round` is what a game of the playoffs is, on its card.
  public init(_ first: ScoreSide, _ second: ScoreSide, small: Bool = false, titled: Bool = false, round: String? = nil) {
    self.first = first
    self.second = second
    isSmall = small
    isTitled = titled
    self.round = round
  }

  public var body: some View {
    let isOver = first.kind == .final && second.kind == .final && !isTitled
    if isSmall, first.odds == nil, !isOver {
      Pair(.small, mine: mine, matchup: true) { SmallHalf(side: $0 == .first ? first : second, isDecided: isDecided) }
    } else {
      PairCard(small: isSmall) {
        if let round { Text(round).textRole(.label).frame(maxWidth: .infinity).padding(.top, isSmall ? 2 : 4).padding(.bottom, isSmall ? 6 : 10) }
        if isSmall {
          Pair(.condensed, mine: mine, matchup: true) { SmallHalf(side: $0 == .first ? first : second, isDecided: isDecided) }
        } else {
          Pair(.full, mine: mine, matchup: true) { FullHalf(side: $0 == .first ? first : second, isDecided: isDecided) }
        }
      } foot: {
        if let a = first.odds, let b = second.odds {
          OddsLine(a, b, first.chance, mine: mine, teams: (first.id, second.id), small: isSmall)
        } else if isOver {
          Text("Final").textRole(.label)
        }
      }
    }
  }

  private var mine: PairPlace? { first.mine ? .first : second.mine ? .second : nil }
  private var isDecided: Bool { first.won != second.won }
}

/// A game that is behind you, among a card's own rows: the same two sides as a matchup, without its colours, so that it isn't
/// taken for the one that is on.
public struct PastPair: View {
  private let first: ScoreSide
  private let second: ScoreSide

  public init(_ first: ScoreSide, _ second: ScoreSide) { (self.first, self.second) = (first, second) }

  public var body: some View { Pair(.condensed) { SmallHalf(side: $0 == .first ? first : second, isDecided: first.won != second.won) } }
}

/// A pair on a card, over a line about the two of them.
public struct PairCard<Halves: View, Foot: View>: View {
  private let isSmall: Bool
  private let halves: Halves
  private let foot: Foot

  public init(small: Bool = false, @ViewBuilder _ halves: () -> Halves, @ViewBuilder foot: () -> Foot) {
    isSmall = small
    self.halves = halves()
    self.foot = foot()
  }

  public var body: some View {
    VStack(spacing: 0) {
      halves
      foot.padding(.horizontal, 14).frame(maxWidth: .infinity, minHeight: isSmall ? 36 : 46)
    }
    .padding([.horizontal, .top], isSmall ? 6 : 8)
    .ground(.panel, in: isSmall ? RoundedRectangle(cornerRadius: 26, style: .continuous) : Card.shape)
  }
}

/// Two sides' chances, each beside its end of the bar.
public struct OddsLine: View {
  private let figures: (String, String)
  private let chance: Double?
  private let mine: PairPlace?
  private let teams: (String, String)
  private let isSmall: Bool

  public init(_ first: String, _ second: String, _ chance: Double?, mine: PairPlace?, teams: (String, String), small: Bool = false) {
    figures = (first, second)
    (self.chance, self.mine, self.teams, isSmall) = (chance, mine, teams, small)
  }

  public var body: some View {
    HStack(spacing: 12) {
      Text(figures.0).fixedSize()
      OddsBar(chance, mine: mine, teams: teams)
      Text(figures.1).fixedSize()
    }
    .textRole(isSmall ? .smallFigure : .figure)
    .lineLimit(1)
    .fixedSize(horizontal: false, vertical: true)
  }
}

private struct FullHalf: View {
  let side: ScoreSide
  let isDecided: Bool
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
    Outward {
      PairScore(side: side, role: .hero, isDecided: isDecided).minimumScaleFactor(0.6)
      if side.won { WonMark() }
    }
    .padding(.top, 8)
    if let expected = side.expected {
      Text(expected).textRole(.smallFigure, quiet: true).foregroundStyle(Ink.detail).lineLimit(1)
    }
  }
}

private struct SmallHalf: View {
  let side: ScoreSide
  let isDecided: Bool
  @Environment(\.dynamicTypeSize) private var size
  @ScaledMetric(relativeTo: .footnote) private var names = 36.0

  var body: some View {
    let big = size.isAccessibilitySize
    Outward(spacing: 7) {
      CrestPicture(side.picture, name: side.name, id: side.id, size: 24)
      Text(side.name).textRole(.label).nameLines(side.name, big ? 4 : 2).minimumScaleFactor(0.8)
    }
    .frame(height: big ? nil : names)
    Outward(alignment: side.won ? .center : .firstTextBaseline) {
      PairScore(side: side, role: .large, isDecided: isDecided)
      if side.won { WonMark() } else if let expected = side.expected { Text(expected).textRole(.smallFigure, quiet: true).foregroundStyle(Ink.detail) }
    }
    .lineLimit(1)
    .padding(.top, 4)
  }
}

/// A side's score: lighter while it is only expected, and once the other side has won.
private struct PairScore: View {
  let side: ScoreSide
  let role: TypeRole
  let isDecided: Bool

  var body: some View {
    let isQuiet = side.kind == .projected || (isDecided && !side.won)
    Text(side.score).textRole(role, quiet: isQuiet).foregroundStyle(isQuiet ? Ink.detail : .words).contentTransition(.numericText()).lineLimit(1)
  }
}

/// The cup beside who won, or beside their score.
public struct WonMark: View {
  @ScaledMetric(relativeTo: .footnote) private var side = 24.0

  public init() {}

  public var body: some View {
    IconImage(.trophy, size: 15, relativeTo: .footnote).centered()
      .foregroundStyle(Behind())
      .frame(width: side, height: side)
      .background(Ink.words, in: .circle)
      .accessibilityElement(children: .ignore)
      .accessibilityLabel("Won")
      .accessibilityAddTraits(.isStaticText)
  }
}

/// Two sides' chances as one bar, in the colours their halves have: yours and the one against you, or where neither is yours
/// each crest's own. The figures stand beside it.
public struct OddsBar: View {
  private let chance: Double?
  private let mine: PairPlace?
  private let teams: (String, String)

  /// `teams` are the two by their ids, which their colours go by where neither is yours.
  public init(_ chance: Double?, mine: PairPlace?, teams: (String, String)) { (self.chance, self.mine, self.teams) = (chance, mine, teams) }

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
    if let mine { return AnyShapeStyle(mine == place ? Ink.hero : .rival) }
    let first = CrestColor.bar(teams.0, beside: nil)
    return AnyShapeStyle((place == .first ? first : CrestColor.bar(teams.1, beside: first)).color)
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
