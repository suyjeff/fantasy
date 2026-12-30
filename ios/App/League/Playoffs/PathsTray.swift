import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// How a team makes the playoffs: what each number of wins would mean, and how far it goes from there.
struct PathsTray: View {
    let id: TeamID
    let league: League

    var body: some View {
        Asked(league, about: .paths(id)) {
            for try await _ in try await league.run(.paths(PathsArg(team: id))) {}
            return try await league.ask(.paths, PathsArg(team: id))
        } content: { slice in
            TrayPage("Playoff Paths", shows: .paths(slice.team.id)) { PathsPage(slice: slice) }
        }
    }
}

private struct PathsPage: View {
    let slice: PathsSlice
    @Environment(AppModel.self) private var app

    var body: some View {
        Panel {
            VStack(alignment: .leading, spacing: 12) {
                ListRow(slice.team.name, detail: slice.team.owner) { Crest(team: slice.team, size: 44) } figures: {}.said(slice.team.name)
                StatCells([StatItem("Playoff odds", slice.odds.text), StatItem("Most likely seed", slice.seed.n.map { Figures.place(Int($0)) } ?? slice.seed.text)])
                if let clinch = PathWords.clinch(slice) { Reasons([Reason(clinch, .pos)]).boxed() }
            }
        }
        if !slice.rows.isEmpty {
            GroupTitle("Playoff Odds by Games Won")
            ForEach(Array(slice.rows.enumerated()), id: \.offset) { _, row in record(row) }
        }
        if !slice.rounds.isEmpty {
            Panel("Odds to Reach Each Round") {
                Lines(slice.rounds) { round in
                    let opponent = PathWords.opponent(round)
                    VStack(alignment: .leading, spacing: 4) {
                        ListRow(round.name, detail: opponent) {} figures: { RowFigures(round.reach.text) }
                        if let share = round.reach.n { Meter(share, of: 1) }
                    }
                    .padding(.bottom, 8)
                    .said(Spoken.sentence(["\(round.name), \(Spoken.figure(round.reach.text)) to reach it", opponent.map(Spoken.figure)]))
                }
            }
        }
    }

    /// One number of wins: the games it takes, and what it comes to.
    private func record(_ row: PathsSlice.Record) -> some View {
        Panel {
            VStack(alignment: .leading, spacing: 16) {
                Beside(spacing: 12) {
                    GamesBadge(wins: row.wins, losses: row.losses)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(PathWords.title(row)).textRole(.title).accessibilityAddTraits(.isHeader)
                        if !PathWords.how(row).isEmpty { Text(PathWords.how(row)).detailed() }
                    }
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    Text(row.playoffs.text).textRole(.figure).lineLimit(1).fixedSize().accessibilityLabel("\(Spoken.figure(row.playoffs.text)) to make the playoffs")
                }
                StatCells([row.seed.map { StatItem("Most likely seed", Figures.place($0)) }, StatItem("Chance of this", row.chance.text)].compactMap { $0 })
                if let need = PathWords.need(row) { Reasons([Reason(need)]).boxed() }
                if !row.picks.isEmpty {
                    Button {
                        app.whatIf = WhatIfArg(picks: row.picks)
                        app.trail.open(.part(.standings))
                    } label: {
                        HStack(spacing: 4) {
                            Text("See in Playoff Scenarios")
                            IconImage(.forward, size: 13, relativeTo: .footnote)
                        }
                    }
                    .smallAction()
                    .accessibilityLabel("See \(PathWords.title(row).lowercased()) in playoff scenarios")
                }
            }
        }
    }
}
