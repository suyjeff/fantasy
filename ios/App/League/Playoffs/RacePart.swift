import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// The race for the playoffs, as it stands or as it would with some results picked.
struct RacePart: View {
    let league: League
    @Environment(AppModel.self) private var app
    @State private var picked = LeagueWords.Odds.playoffs

    var body: some View {
        if let picks = app.whatIf {
            WhatIfPart(league: league, arg: picks, odds: $picked)
        } else {
            Asked(league, about: .part(.playoffs)) {
                try await league.ask(.race)
            } content: { slice in
                PartPage(league: league) { page(slice) }
            }
        }
    }

    @ViewBuilder private func page(_ slice: RaceSlice) -> some View {
        let open = LeagueWords.odds(slice)
        let odds = open.contains(picked) ? picked : open.first ?? .title
        if let head = slice.head {
            Panel(head.heading) {
                if let opponent = head.opponent {
                    Opens(.team(opponent.id), said: "Against \(opponent.name)") {
                        HStack(spacing: 10) {
                            Crest(team: opponent)
                            Text("vs \(opponent.name)").textRole(.rowName)
                        }
                    }
                }
                if let place = head.where { Text(place).textRole(.rowName) }
                if !head.title.isNone { LabeledContent("Your title odds", value: head.title.text).labeledContentStyle(.figure) }
            }
        }
        Panel {
            if LeagueWords.plays(slice) {
                Menus {
                    Button("What If…") { app.whatIf = WhatIfArg() }.contentAction().accessibilityHint("Pick winners and see the odds change")
                    Button("Play It Out") { app.trail.open(.season) }.contentAction().accessibilityHint("Plays one season to the end").accessibilityIdentifier("open season")
                }
            }
            if open.count > 1 {
                OptionMenu("Odds", selection: Binding { odds } set: { picked = $0 }, options: open.map { .init($0, $0.title) })
            } else {
                Text(odds.title).textRole(.sectionHeader).accessibilityAddTraits(.isHeader)
            }
            if let race = LeagueWords.race(slice) { Text(race).detailed() }
            Lines(slice.rows) { row in
                RaceRow(line: row, figure: odds.figure(row), odds: odds)
            }
        }
        if let bowl = slice.bowl {
            Panel(bowl.name) {
                Lines(bowl.rows) { row in
                    TeamLine(place: nil, team: row.team, detail: row.team.owner, said: [Spoken.figure(row.p.text)]) { Text(row.p.text).textRole(.rowFigure).lineLimit(1) }
                }
            }
        }
        if !slice.rows.isEmpty { Panel("Bracket") { Onward(slice.set ? "See the Bracket" : "See the Bracket So Far", to: .bracket) } }
        // ESPN has no way back to the seasons before.
        if league.asked?.provider != .espn { Panel { Onward("Past Champions", to: .champions) } }
    }
}
