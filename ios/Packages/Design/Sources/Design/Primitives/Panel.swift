import SwiftUI

/// The shape of a section, which what is on it nests in.
enum Card {
  static let radius: CGFloat = 24
  /// Around what is inside.
  static let inset: CGFloat = 14
  /// What a box on a section rounds to, so the two curves run together.
  static let inner = radius - inset
  static let margin: CGFloat = 16
  static let gap: CGFloat = 12
}

/// A section of a page: a rounded card with its title, its content and small print, and the space to the next one.
public struct Panel<Content: View>: View {
  private let title: String?
  private let footnote: String?
  private let content: Content

  public init(_ title: String? = nil, footnote: String? = nil, @ViewBuilder content: () -> Content) {
    self.title = title
    self.footnote = footnote
    self.content = content()
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      if let title {
        Text(title).textRole(.sectionHeader).accessibilityAddTraits(.isHeader)
      }
      content
      if let footnote { Footnote(footnote) }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(Card.inset)
    .background(Color.panel, in: .rect(cornerRadius: Card.radius, style: .continuous))
    .padding(.horizontal, Card.margin)
    .padding(.bottom, Card.gap)
  }
}

/// What a screen is about, on the one deep card it opens with. Everything on it is drawn as in dark, whichever the phone is in.
public struct HeroPanel<Content: View>: View {
  private let title: String?
  private let content: Content

  public init(_ title: String? = nil, @ViewBuilder content: () -> Content) {
    self.title = title
    self.content = content()
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      if let title { Text(title).textRole(.sectionHeader).accessibilityAddTraits(.isHeader) }
      content
    }
    .foregroundStyle(Color.primary)
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(Card.inset + 2)
    .background(Color.ink(.hero), in: .rect(cornerRadius: Card.radius, style: .continuous))
    .environment(\.colorScheme, .dark)
    .environment(\.onHero, true)
    .padding(.horizontal, Card.margin)
    .padding(.bottom, Card.gap)
  }
}

extension EnvironmentValues {
  /// Boxes on the deep card are a lighter shade of it.
  @Entry var onHero = false
}

/// What stands on the page over the sections: a list's filters, and what its figures count.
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

/// A name over several sections that belong together.
public struct GroupTitle: View {
  private let title: String

  public init(_ title: String) { self.title = title }

  public var body: some View {
    PageHead { Text(title).textRole(.sectionHeader).accessibilityAddTraits(.isHeader).padding(.leading, Card.inset) }
      .padding(.top, 8)
  }
}

extension View {
  /// A row of a list too long to be one section: each draws its share of the card, so only those on screen are made.
  public func cardRow(first: Bool, last: Bool) -> some View {
    let (top, bottom) = (first ? Card.radius : 0, last ? Card.radius : 0)
    return padding(.vertical, 8)
    .padding(.horizontal, Card.inset)
    .padding(.top, first ? 6 : 0)
    .padding(.bottom, last ? 6 : 0)
    .background(
      Color.panel,
      in: UnevenRoundedRectangle(topLeadingRadius: top, bottomLeadingRadius: bottom, bottomTrailingRadius: bottom, topTrailingRadius: top, style: .continuous))
    .padding(.horizontal, Card.margin)
    .padding(.bottom, last ? Card.gap : 0)
  }
}

/// `LabeledContent` with a figure on its right: a label and a value on one line, stacked at the accessibility sizes.
public struct FigureLabeledStyle: LabeledContentStyle {
  public init() {}

  public func makeBody(configuration: Configuration) -> some View {
    Row(configuration: configuration)
  }

  private struct Row: View {
    let configuration: LabeledContentStyleConfiguration
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
      let layout = size.isAccessibilitySize
        ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2)) : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 12))
      layout {
        configuration.label.textRole(.chip).foregroundStyle(Color.ink(.detail)).fixedSize(horizontal: false, vertical: true)
        if !size.isAccessibilitySize { Spacer(minLength: 0) }
        configuration.content.textRole(.rowFigure).foregroundStyle(Color.primary)
      }
      .frame(minHeight: 36)
      .accessibilityElement(children: .combine)
    }
  }
}

extension LabeledContentStyle where Self == FigureLabeledStyle {
  public static var figure: FigureLabeledStyle { FigureLabeledStyle() }
}
