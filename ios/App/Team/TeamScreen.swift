import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Your team: this week's lineup, who to pick up, and everyone you have.
struct TeamScreen: View {
    let league: League
    @Environment(AppModel.self) private var app

    var body: some View {
        let part = app.trail.part(of: .team) ?? .lineup
        NavigationStack {
            Group {
                switch part {
                case .lineup: LineupPart(league: league)
                case .waivers: WaiversPart(league: league)
                case .roster: RosterPart(league: league)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color.page)
            .navigationTitle(TabName.team.title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                LeagueMenu()
                ToolbarItem(placement: .principal) { PartPicker(tab: .team, part: part) }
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
