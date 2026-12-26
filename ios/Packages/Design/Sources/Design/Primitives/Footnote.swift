import SwiftUI

/// The small print under a section: two lines, and a tap for the rest. At the accessibility sizes two lines hold too few
/// words to choose by, so it's all there.
public struct Footnote: View {
  private let text: String
  @State private var open = false
  @State private var shownHeight: CGFloat = 0
  @State private var fullHeight: CGFloat = 0
  @Environment(\.dynamicTypeSize) private var size

  public init(_ text: String) {
    self.text = text
  }

  public var body: some View {
    if size.isAccessibilitySize {
      words.fixedSize(horizontal: false, vertical: true)
    } else {
      VStack(alignment: .leading, spacing: 2) {
        words
          .lineLimit(open ? nil : 2)
          .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { shownHeight = $0 }
          .background(alignment: .top) {
            words
              .fixedSize(horizontal: false, vertical: true)
              .hidden()
              .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { fullHeight = $0 }
          }
        if isLong {
          Text(verbatim: open ? "Less" : "More").textRole(.rowDetail).toned(.accent)
        }
      }
      .contentShape(Rectangle())
      .gesture(TapGesture().onEnded { open.toggle() }, isEnabled: isLong)
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(text)
      .accessibilityAddTraits(.isStaticText)
    }
  }

  // Closed, the rest is what two lines leave out. VoiceOver reads all of it either way, so to it this is only text.
  private var isLong: Bool { open || fullHeight > shownHeight + 1 }

  private var words: some View {
    Text(text)
      .textRole(.rowDetail)
      .foregroundStyle(Color.ink(.detail))
      .frame(maxWidth: .infinity, alignment: .leading)
  }
}
