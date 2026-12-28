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

/// A tab that is one page: its name, large, and what stands at the other end. It stays while the
/// page goes under it, blurred only as much as the system does it.
struct TabHead<Side: View>: View {
    let title: String
    /// Held or tapped, the title opens what else there is of this tab, over the page.
    var isOpen: Binding<Bool>?
    var finger: Binding<HeldFinger?> = .constant(nil)
    @ViewBuilder let side: Side

    var body: some View {
        HStack(spacing: 0) {
            if let isOpen { titled(isOpen).holds(open: isOpen, finger: finger) } else { name }
            Spacer(minLength: 12)
            side
        }
        .frame(minHeight: 44)
        .foregroundStyle(Ink.words)
        .motion(.move, value: isOpen?.wrappedValue)
        .onPage()
        // A little of the page over the system's blur, so that what passes behind the title doesn't get in its way.
        .background {
            Rectangle().fill(Ink.page.opacity(0.4))
                .mask { LinearGradient(stops: [.init(color: .black, location: 0.75), .init(color: .clear, location: 1)], startPoint: .top, endPoint: .bottom) }
                .ignoresSafeArea(edges: .top)
        }
    }

    private var name: some View {
        Text(title).textRole(.hero).lineLimit(1).minimumScaleFactor(0.6).accessibilityAddTraits(.isHeader).accessibilityIdentifier("title")
    }

    private func titled(_ isOpen: Binding<Bool>) -> some View {
        HStack(spacing: 8) {
            name
            IconImage(.down, size: 18).rotationEffect(.degrees(isOpen.wrappedValue ? 180 : 0))
                .frame(width: 32, height: 32)
                .background(Ink.words.opacity(isOpen.wrappedValue ? 0.14 : 0.08), in: .circle)
                .frame(minWidth: 44, minHeight: 44, alignment: .leading)
                .accessibilityElement()
                .accessibilityAddTraits(.isButton)
                .accessibilityLabel("Other Weeks")
                .accessibilityValue(isOpen.wrappedValue ? "Shown" : "Hidden")
                .accessibilityIdentifier("other weeks")
                .accessibilityAction { isOpen.wrappedValue.toggle() }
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
