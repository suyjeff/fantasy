import LeagueModel
import Screens
import SwiftUI

/// Your team: this week's lineup, who to pick up, and everyone you have.
struct TeamScreen: View {
    let league: League
    @Environment(AppModel.self) private var app

    var body: some View {
        let part = app.trail.part(of: .team) ?? .lineup
        PartedTab(tab: .team, part: part) {
            switch part {
            case .waivers: WaiversPart(league: league)
            case .roster: RosterPart(league: league)
            default: LineupPart(league: league)
            }
        }
    }
}
