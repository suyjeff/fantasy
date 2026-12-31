import Design
import SwiftUI

/// Side by side, or one over the other at the accessibility sizes.
struct Beside<Content: View>: View {
    private let alignment: VerticalAlignment
    private let spacing: CGFloat
    private let content: Content
    @Environment(\.dynamicTypeSize) private var size

    init(alignment: VerticalAlignment = .center, spacing: CGFloat = 10, @ViewBuilder content: () -> Content) {
        self.alignment = alignment
        self.spacing = spacing
        self.content = content()
    }

    var body: some View {
        let layout = size.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6)) : AnyLayout(HStackLayout(alignment: alignment, spacing: spacing))
        layout { content }
    }
}

/// A list's rows. Each has its own room, so nothing goes between them but where each is a thing of its own to read, `divided`.
struct Lines<Item, Line: View>: View {
    let items: [Item]
    let divided: Bool
    let spacing: CGFloat
    @ViewBuilder let line: (Item) -> Line

    init(_ items: [Item], divided: Bool = false, spacing: CGFloat = 0, @ViewBuilder line: @escaping (Item) -> Line) {
        self.items = items
        self.divided = divided
        self.spacing = spacing
        self.line = line
    }

    var body: some View {
        VStack(alignment: .leading, spacing: spacing) {
            ForEach(Array(items.enumerated()), id: \.offset) { index, item in
                if divided, index > 0 { SoftLine() }
                line(item)
            }
        }
        // A row has its own room under it, which at the end of a card would come on top of the card's.
        .padding(.bottom, -8)
    }
}

extension View {
    /// A second line: 14pt, in the detail ink.
    func detailed() -> some View { textRole(.detail).foregroundStyle(Ink.detail) }

    /// Something that is a card by itself, at the page's margins.
    func onPage() -> some View { padding(.horizontal, Card.margin).padding(.bottom, Card.gap) }

    /// Reads as one thing, said this way.
    func said(_ words: String) -> some View {
        accessibilityElement(children: .ignore).accessibilityLabel(words).accessibilityAddTraits(.isStaticText)
    }
}
