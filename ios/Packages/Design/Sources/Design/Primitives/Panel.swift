import SwiftUI

/// A section of a page, edge to edge: its title, its content, small print, and a hairline under it. No frame.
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
    VStack(alignment: .leading, spacing: 0) {
      VStack(alignment: .leading, spacing: 8) {
        if let title {
          Text(title).textRole(.sectionHeader).accessibilityAddTraits(.isHeader)
        }
        content
        if let footnote { Footnote(footnote) }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.horizontal, 16)
      .padding(.vertical, 12)
      Divider()
    }
    .background(Color.panel)
  }
}

/// A row that opens the whole list a section shows the top of.
public struct ShowMore<Destination: Hashable>: View {
  private let title: String
  private let destination: Destination

  /// `title` says how many there are: "All 48 players".
  public init(_ title: String, to destination: Destination) {
    self.title = title
    self.destination = destination
  }

  public var body: some View {
    NavigationLink(value: destination) {
      HStack {
        Text(title).textRole(.rowName).multilineTextAlignment(.leading)
        Spacer(minLength: 8)
        Image(systemName: "chevron.right").imageScale(.small).accessibilityHidden(true)
      }
      .toned(.accent)
      .frame(minHeight: 44)
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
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
        configuration.label.textRole(.rowName).fixedSize(horizontal: false, vertical: true)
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
