import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Everyone in order, with one figure each: their odds, or anything else about their season.
struct StandingsPart: View {
    let league: League
    @Environment(AppModel.self) private var app
    @State private var picked: LeagueWords.Shown?

    private struct Table: Sendable {
        let standings: StandingsSlice
        let race: RaceSlice
    }

    var body: some View {
        Asked(league, about: .part(.standings)) {
            Table(standings: try await league.ask(.standings), race: try await league.ask(.race))
        } content: { (table: Table) in
            PartPage(league: league) { page(table.standings, table.race) }
        }
    }

    @ViewBuilder private func page(_ slice: StandingsSlice, _ race: RaceSlice) -> some View {
        if let head = race.head { HeadPanel(head: head) }
        if LeagueWords.plays(race) {
            Onward("Playoff Scenarios", detail: LeagueWords.scenarios(race), id: "open scenarios") { app.whatIf = WhatIfArg() }
        }
        let options = LeagueWords.shown(slice, race)
        let shown = picked.flatMap { options.contains($0) ? $0 : nil } ?? options.first ?? .column(.pf)
        Panel("Standings") {
            OptionMenu("Show", selection: Binding { shown } set: { picked = $0 }, options: options.map { .init($0, $0.title, detail: $0.key) }, look: .words)
        } content: {
            VStack(spacing: 0) {
                ForEach(slice.rows, id: \.team.id) { row in
                    let figure = shown.figure(row, race)
                    TeamLine(
                        place: row.seed, team: row.team, detail: LeagueWords.detail(row.record, row.status ?? LeagueWords.streak(row.streak)),
                        said: [shown.verb.map { "\(Spoken.figure(figure)) \($0)" } ?? "\(shown.title.lowercased()) \(Spoken.figure(figure))"]
                    ) { RowFigures(figure) }
                    if row.seed == slice.cut, row.seed < slice.rows.count { Cutoff("Playoff cutoff") }
                }
            }
        }
        if let bowl = race.bowl {
            Panel(bowl.name) {
                Lines(bowl.rows) { row in
                    TeamLine(team: row.team, said: [Spoken.figure(row.p.text)]) { RowFigures(row.p.text) }
                }
            }
        }
        if LeagueWords.plays(race) { Onward("Simulated Season", detail: "Play out the games left once", to: .season) }
    }
}

/// Your place in the playoffs, once they are on.
private struct HeadPanel: View {
    let head: PlayoffHead

    var body: some View {
        Panel(head.heading) {
            if let opponent = head.opponent {
                TeamLine(team: opponent, detail: opponent.owner, said: head.win.isNone ? [] : ["\(Spoken.figure(head.win.text)) to beat them"]) {
                    if !head.win.isNone { RowFigures(head.win.text, unit: "to beat") }
                }
            }
            if let place = head.where { Text(place).textRole(.prose).fixedSize(horizontal: false, vertical: true) }
            // The table under it has them too.
            if head.opponent == nil, !head.title.isNone { FigureRow("Title odds", head.title.text) }
        }
    }
}
