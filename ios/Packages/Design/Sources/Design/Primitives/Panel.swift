import SwiftUI

/// The shape of a card, which what is on it nests in.
public enum Card {
  public static let radius: CGFloat = 36
  /// Around what is inside.
  public static let inset: CGFloat = 22
  public static let margin: CGFloat = 16
  public static let gap: CGFloat = 12
  /// Between boxes that belong together, whose facing corners are nearly square.
  public static let seam: CGFloat = 4
  static var shape: RoundedRectangle { RoundedRectangle(cornerRadius: radius, style: .continuous) }
}

/// A section of a page: a card with its title and its content, and the space to the next one.
public struct Panel<Side: View, Content: View>: View {
  private let title: String?
  private let badge: TitleBadge?
  private let inset: CGFloat
  private let side: Side
  private let content: Content

  /// `side` is at the title's other end: what the figures under it are, or the menu that changes them.
  public init(_ title: String? = nil, badge: TitleBadge? = nil, inset: CGFloat = Card.inset, @ViewBuilder side: () -> Side, @ViewBuilder content: () -> Content) {
    self.title = title
    self.badge = badge
    self.inset = inset
    self.side = side()
    self.content = content()
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      if title != nil || Side.self != EmptyView.self {
        CardHead(title, badge: badge) { side }.padding(.bottom, 10)
      }
      content
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(inset)
    .ground(.panel, in: Card.shape)
    .padding(.horizontal, Card.margin)
    .padding(.bottom, Card.gap)
  }
}

extension Panel where Side == EmptyView {
  public init(_ title: String? = nil, inset: CGFloat = Card.inset, @ViewBuilder content: () -> Content) {
    self.init(title, inset: inset, side: { EmptyView() }, content: content)
  }
}

/// An icon in its tone before a card's title, for two cards that say opposite things of the same kind.
public struct TitleBadge: Sendable {
  let icon: Icon
  let tone: Tone
  public init(_ icon: Icon, _ tone: Tone) { (self.icon, self.tone) = (icon, tone) }
}

/// A title and what stands at its other end, which goes under it where the two don't fit.
public struct CardHead<Side: View>: View {
  private let title: String?
  private let badge: TitleBadge?
  private let side: Side

  public init(_ title: String?, badge: TitleBadge? = nil, @ViewBuilder side: () -> Side) {
    self.title = title
    self.badge = badge
    self.side = side()
  }

  public var body: some View {
    ViewThatFits(in: .horizontal) {
      HStack(alignment: .firstTextBaseline, spacing: 12) {
        words.lineLimit(1)
        Spacer(minLength: 0)
        side
      }
      VStack(alignment: .leading, spacing: 4) {
        words.fixedSize(horizontal: false, vertical: true)
        side
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
    .textRole(.detail)
    .foregroundStyle(Ink.detail)
  }

  @ViewBuilder private var words: some View {
    if let title {
      let name = Text(title).textRole(.title).foregroundStyle(Ink.words).accessibilityAddTraits(.isHeader)
      if let badge {
        HStack(spacing: 9) {
          IconImage(badge.icon, size: 16).toned(badge.tone)
            .frame(width: 28, height: 28)
            .background((badge.tone.ink ?? .words).opacity(Wash.pill), in: .circle)
            .dynamicTypeSize(...DynamicTypeSize.large)
            .accessibilityHidden(true)
          name
        }
      } else {
        name
      }
    }
  }
}

/// The block a sheet opens with, in its own colour from edge to edge, with the sheet's bar on it.
public struct HeroBlock<Content: View>: View {
  private let content: Content

  public init(@ViewBuilder content: () -> Content) { self.content = content() }

  public var body: some View {
    VStack(alignment: .leading, spacing: 0) { content }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.horizontal, Card.margin)
      .padding(.bottom, Card.margin)
      .ground(.hero, in: UnevenRoundedRectangle(bottomLeadingRadius: Card.radius, bottomTrailingRadius: Card.radius, style: .continuous))
      // Pulled down, or under the bar, it goes on.
      .background(alignment: .top) { Rectangle().fill(Ink.hero).frame(height: 900).offset(y: -899) }
      .padding(.bottom, Card.gap)
  }
}

/// What stands on the page over the cards: a list's filters, and what its figures count.
public struct PageHead<Content: View>: View {
  private let content: Content

  public init(@ViewBuilder content: () -> Content) { self.content = content() }

  public var body: some View {
    VStack(alignment: .leading, spacing: 8) { content }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.horizontal, Card.margin)
      .padding(.bottom, Card.gap)
  }
}

/// A name over several cards that belong together, and what stands at its other end.
public struct GroupTitle<Side: View>: View {
  private let title: String
  private let side: Side

  public init(_ title: String, @ViewBuilder side: () -> Side = { EmptyView() }) {
    self.title = title
    self.side = side()
  }

  public var body: some View {
    PageHead { CardHead(title) { side }.padding(.horizontal, Card.inset) }.padding(.top, 8)
  }
}

/// Between two things of one kind on a card, where space alone would run them together.
public struct SoftLine: View {
  public init() {}
  public var body: some View { Rectangle().fill(Ink.words.opacity(0.1)).frame(height: 1).accessibilityHidden(true) }
}

/// The same between two groups of rows. It waves, so that it isn't taken for the edge of one.
public struct WavyLine: View {
  public init() {}
  public var body: some View {
    Wave().stroke(Ink.words.opacity(0.16), style: StrokeStyle(lineWidth: 1.8, lineCap: .round)).frame(height: 3.5).padding(.horizontal, 1).accessibilityHidden(true)
  }
}

extension View {
  /// A row of a list too long to be one card: each draws its share of it, so only those on screen are made.
  public func cardRow(first: Bool, last: Bool) -> some View {
    let (top, bottom) = (first ? Card.radius : 0, last ? Card.radius : 0)
    return frame(maxWidth: .infinity, alignment: .leading)
      .padding(.horizontal, Card.inset)
      .padding(.top, first ? 16 : 0)
      .padding(.bottom, last ? 16 : 0)
      .ground(.panel, in: UnevenRoundedRectangle(topLeadingRadius: top, bottomLeadingRadius: bottom, bottomTrailingRadius: bottom, topTrailingRadius: top, style: .continuous))
      .padding(.horizontal, Card.margin)
      .padding(.bottom, last ? Card.gap : 0)
  }

  /// A box of its own on a card.
  public func boxed(radius: CGFloat = 16) -> some View {
    padding(12)
      .frame(maxWidth: .infinity, alignment: .topLeading)
      .ground(.box, in: RoundedRectangle(cornerRadius: radius, style: .continuous))
  }
}
