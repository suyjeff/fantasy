import LeagueModel
import Screens
import SwiftUI

/// Your team: this week's lineup, who to pick up, and everyone you have.
struct TeamScreen: View {
    let league: League
    @Environment(AppModel.self) private var app
    // What each page is set to show, here so that it stands while another is up.
    @State private var waivers = WaiversPart.Shown()
    @State private var measure = TeamWords.Measure.perWeek

    var body: some View {
        let part = app.trail.part(of: .team) ?? .lineup
        PartedTab(tab: .team, part: part) {
            switch part {
            case .waivers: WaiversPart(league: league, shown: $waivers)
            case .roster: RosterPart(league: league, measure: $measure)
            default: LineupPart(league: league)
            }
        }
    }
}
