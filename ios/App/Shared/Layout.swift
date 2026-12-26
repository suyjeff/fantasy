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

/// Rows with hairlines between them.
struct Lines<Item, Line: View>: View {
    let items: [Item]
    @ViewBuilder let line: (Item) -> Line

    init(_ items: [Item], @ViewBuilder line: @escaping (Item) -> Line) {
        self.items = items
        self.line = line
    }

    var body: some View {
        VStack(spacing: 0) {
            ForEach(Array(items.enumerated()), id: \.offset) { index, item in
                if index > 0 { Divider() }
                line(item).padding(.vertical, 6)
            }
        }
    }
}

extension View {
    /// A second line: 13pt, in the detail ink.
    func detailed() -> some View { textRole(.rowDetail).foregroundStyle(Color.ink(.detail)) }
}
