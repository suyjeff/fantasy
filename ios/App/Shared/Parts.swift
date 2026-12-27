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

/// A tab that is one page: its name, large, and what stands at the other end. It stays while the page goes under it.
struct TabHead<Side: View>: View {
    let title: String
    @ViewBuilder let side: Side

    var body: some View {
        HStack(spacing: 12) {
            Text(title).textRole(.hero).lineLimit(1).minimumScaleFactor(0.6).accessibilityAddTraits(.isHeader).accessibilityIdentifier("title")
            Spacer(minLength: 0)
            side
        }
        .frame(minHeight: 44)
        .onPage()
        // The page ends under it, and doesn't show through: words over words read as neither.
        .background {
            Rectangle().fill(Ink.page)
                .mask {
                    VStack(spacing: 0) {
                        Rectangle()
                        LinearGradient(colors: [.black, .clear], startPoint: .top, endPoint: .bottom).frame(height: Card.gap + 4)
                    }
                }
                .padding(.bottom, -4)
                .ignoresSafeArea(edges: .top)
        }
    }
}

extension League {
    /// Read again because somebody asked, who is told how it went.
    func pull() async {
        await retry()
        (trouble == nil ? Feel.success : .error).play()
    }
}
