import Design
import LeagueModel
import Screens
import SwiftUI

/// A tab with more than one page. The control that switches them stays at the top while the page goes under it.
struct PartedTab<Content: View>: View {
    let tab: TabName
    let part: TabPart
    @ViewBuilder let content: Content
    @Environment(AppModel.self) private var app

    var body: some View {
        content
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .safeAreaBar(edge: .top, spacing: 0) {
                Segments(tab.title, selection: Binding { part } set: { app.trail.open(.part($0)) }, options: TabPart.of(tab).map { (value: $0, title: $0.title) })
                    .onPage()
            }
            .background(Ink.page)
    }
}

/// A tab's page: its sections, pulled down to read the league again.
struct PartPage<Content: View>: View {
    let league: League
    @ViewBuilder let content: Content

    var body: some View {
        ScrollView {
            LazyVStack(spacing: 0) { content }
        }
        .refreshable { await league.pull() }
    }
}

/// A tab that is one page: its name, large, what stands at the other end, and a line of its own under them. It stays while the
/// page goes under it, blurred only as much as the system does it.
struct TabHead<Side: View, Under: View>: View {
    let title: String
    /// Under the title it opens, or closes, what else there is of this tab.
    var isOpen: Binding<Bool>?
    @ViewBuilder let side: Side
    @ViewBuilder let under: Under

    var body: some View {
        VStack(spacing: 10) {
            HStack(spacing: 8) {
                Text(title).textRole(.hero).lineLimit(1).minimumScaleFactor(0.6).accessibilityAddTraits(.isHeader).accessibilityIdentifier("title")
                    .onTapGesture { isOpen?.wrappedValue.toggle() }
                if let isOpen {
                    Button { isOpen.wrappedValue.toggle() } label: {
                        IconImage(.down, size: 18).rotationEffect(.degrees(isOpen.wrappedValue ? 180 : 0))
                            .frame(width: 32, height: 32)
                            .background(Ink.words.opacity(0.08), in: .circle)
                            .frame(minWidth: 44, minHeight: 44, alignment: .leading)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Other Weeks")
                    .accessibilityValue(isOpen.wrappedValue ? "Shown" : "Hidden")
                    .accessibilityIdentifier("other weeks")
                }
                Spacer(minLength: 4)
                side
            }
            .frame(minHeight: 44)
            under
        }
        .foregroundStyle(Ink.words)
        .motion(.move, value: isOpen?.wrappedValue)
        .feels(.tap, isOpen?.wrappedValue)
        .onPage()
    }
}

extension League {
    /// Read again because somebody asked, who is told how it went.
    func pull() async {
        await retry()
        (trouble == nil ? Feel.success : .error).play()
    }
}
