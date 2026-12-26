import Design
import LeagueModel
import Screens
import SwiftUI

/// A tab with more than one page, and the control in its bar that switches them.
struct PartedTab<Content: View>: View {
    let tab: TabName
    let part: TabPart
    @ViewBuilder let content: Content

    var body: some View {
        NavigationStack {
            Group { content }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Color.page)
                .navigationTitle(tab.title)
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    LeagueMenu()
                    ToolbarItem(placement: .principal) { PartPicker(tab: tab, part: part) }
                }
        }
    }
}

/// A tab's pages, side by side in its bar.
struct PartPicker: View {
    let tab: TabName
    let part: TabPart
    @Environment(AppModel.self) private var app

    var body: some View {
        Picker(tab.title, selection: Binding { part } set: { app.trail.open(.part($0)) }) {
            ForEach(TabPart.of(tab), id: \.self) { Text($0.title).tag($0) }
        }
        .pickerStyle(.segmented)
        .fixedSize()
        .sensoryFeedback(.tick, trigger: part)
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
        .refreshable { await league.refresh() }
    }
}

/// Menus in a row, or one under another where they don't fit.
struct Menus<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 20) { content }
            VStack(alignment: .leading, spacing: 0) { content }
        }
    }
}
