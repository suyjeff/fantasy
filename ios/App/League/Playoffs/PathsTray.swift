import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// The ways a team gets in: what each record would mean, and the road after it.
struct PathsTray: View {
    let id: TeamID
    let league: League

    var body: some View {
        Asked(league, about: .paths(id)) {
            for try await _ in try await league.run(.paths(PathsArg(team: id))) {}
            return try await league.ask(.paths, PathsArg(team: id))
        } content: { slice in
            TrayPage("Ways In", shows: .paths(slice.team.id)) { PathsPage(slice: slice) }
        }
    }
}

private struct PathsPage: View {
    let slice: PathsSlice
    @Environment(AppModel.self) private var app

    var body: some View {
        Panel {
            HStack(spacing: 12) {
                Crest(team: slice.team, size: 40)
                Text(slice.team.name).textRole(.rowName)
            }
            StatGrid([
                StatItem("Playoffs", slice.odds.text, share: slice.odds.n),
                StatItem("Likeliest seed", slice.seed.text),
            ])
            if let clinch = PathWords.clinch(slice) { Text(clinch).textRole(.rowDetail).fixedSize(horizontal: false, vertical: true) }
        }
        if !slice.rows.isEmpty {
            Panel("By Record") {
                Lines(slice.rows) { row in
                    VStack(alignment: .leading, spacing: 4) {
                        Beside(alignment: .firstTextBaseline) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(PathWords.title(row)).textRole(.rowName)
                                Text(PathWords.how(row)).textRole(.rowDetail).fixedSize(horizontal: false, vertical: true)
                                if let need = PathWords.need(row) { Text(need).detailed().fixedSize(horizontal: false, vertical: true) }
                                Text("\(row.chance.text) chance of it").detailed()
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            VStack(alignment: .trailing, spacing: 2) {
                                Text(row.playoffs.text).textRole(.rowFigure).lineLimit(1)
                                if let seed = row.seed { Text("likely #\(seed)").detailed() }
                            }
                            .fixedSize()
                        }
                        .accessibilityElement(children: .combine)
                        if !row.picks.isEmpty {
                            Button("Try It in What If") {
                                app.whatIf = WhatIfArg(picks: row.picks)
                                app.trail.open(.part(.playoffs))
                            }
                            .frame(minHeight: 44)
                            .accessibilityLabel("Try \(PathWords.title(row).lowercased()) in what if")
                        }
                    }
                }
            }
        }
        if !slice.rounds.isEmpty {
            Panel("The Road") {
                Lines(slice.rounds) { round in
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(alignment: .firstTextBaseline) {
                            Text(round.name).textRole(.rowName)
                            Spacer(minLength: 8)
                            Text(round.reach.text).textRole(.rowFigure).lineLimit(1)
                        }
                        if let share = round.reach.n { Meter(share, of: 1) }
                        if let opponent = PathWords.opponent(round) { Text(opponent).detailed() }
                    }
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(Spoken.sentence(["\(round.name), \(Spoken.figure(round.reach.text)) to get there", PathWords.opponent(round).map(Spoken.figure)]))
                }
            }
        }
    }
}
