import Design
import LeagueModel
import Screens
import SwiftUI

/// A tab with more than one page. Its name, which for Team is your team's, and the control that switches them stay at the top while the page goes under them.
struct PartedTab<Content: View>: View {
    let tab: TabName
    let part: TabPart
    @ViewBuilder let content: Content
    @Environment(AppModel.self) private var app

    var body: some View {
        content
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .safeAreaBar(edge: .top, spacing: 0) {
                VStack(spacing: 0) {
                    TabHead(title: tab == .team ? app.me?.name ?? tab.title : tab.title) {}
                    Segments(tab.title, selection: Binding { part } set: { app.trail.open(.part($0)) }, options: TabPart.of(tab).map { (value: $0, title: $0.title) })
                        .onPage()
                }
                .overPage()
            }
            .scrollEdgeEffectStyle(.soft, for: .top)
            .background(Ink.page)
    }
}

/// A tab's page: its sections, pulled down to read the league again.
struct PartPage<Content: View>: View {
    let league: League
    @ViewBuilder let content: Content

    var body: some View {
        PullPage { await league.pulled() } content: {
            LazyVStack(spacing: 0) { content }
        }
    }
}

/// A tab's name, large, and what stands at the other end.
struct TabHead<Side: View>: View {
    let title: String
    /// Held or tapped, the title opens what else there is of this tab, over the page.
    var isOpen: Binding<Bool>?
    var finger: Binding<HeldFinger?> = .constant(nil)
    @ViewBuilder let side: Side
    @Environment(AppModel.self) private var app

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
    }

    private var name: some View {
        Text(title).textRole(.hero).morphs(title).lineLimit(1).minimumScaleFactor(0.6).frame(minHeight: 44).accessibilityAddTraits(.isHeader).accessibilityIdentifier("title")
            .accessibilityAction(named: "Refresh") { Task { await app.league?.pulled() } }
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

extension View {
    /// Stays at the top while the page goes under it: a little of the page over the system's blur, so that what passes behind a
    /// title doesn't get in its way.
    func overPage() -> some View { background { Veil().padding(.bottom, -6).ignoresSafeArea(edges: .top) } }
}

private struct Veil: View {
    @Environment(\.theme) private var theme

    var body: some View {
        // Two fills and no mask, which would be drawn apart from the page on every frame it scrolls.
        let page = Ink.page.color(in: theme)
        VStack(spacing: 0) {
            page.opacity(0.88)
            LinearGradient(colors: [page.opacity(0.88), page.opacity(0)], startPoint: .top, endPoint: .bottom).frame(height: 14)
        }
    }
}

extension League {
    /// Read again because the page was pulled down, whose way back says it went well.
    func pulled() async {
        await retry()
        if trouble != nil { Feel.error.play() }
    }
    /// Read again because somebody asked, who is told how it went.
    func pull() async {
        await retry()
        (trouble == nil ? Feel.success : .error).play()
    }
}

/// Whether something in a list is picked: a tick on your colour, or an empty ring.
struct CheckMark: View {
    let isOn: Bool

    var body: some View {
        ZStack {
            if isOn {
                Circle().fill(Ink.hero)
                IconImage(.check, size: 15).foregroundStyle(Ink.onHero)
            } else {
                Circle().strokeBorder(Ink.detail.opacity(0.6), lineWidth: 1.5)
            }
        }
        .frame(width: 24, height: 24)
        .dynamicTypeSize(...DynamicTypeSize.large)
        .accessibilityHidden(true)
    }
}
