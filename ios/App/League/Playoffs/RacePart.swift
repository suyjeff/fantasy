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
            HeroPanel(head.heading) {
                if let opponent = head.opponent {
                    TeamLine(team: opponent, detail: "Your opponent") {}
                }
                if let place = head.where { Text(place).textRole(.rowName) }
                if !head.title.isNone { LabeledContent("Your title odds", value: head.title.text).labeledContentStyle(.figure) }
            }
        }
        let race = LeagueWords.race(slice)
        if open.count > 1 || LeagueWords.plays(slice) || race != nil {
            PageHead {
                FilterRow {
                    if open.count > 1 {
                        OptionMenu("Odds", selection: Binding { odds } set: { picked = $0 }, options: open.map { .init($0, $0.title) })
                    }
                    if LeagueWords.plays(slice) {
                        Button("What If…") { app.whatIf = WhatIfArg() }.contentAction().accessibilityHint("Pick winners and see the odds change")
                        Button("Simulate the Season") { app.trail.open(.season) }.contentAction().accessibilityHint("Plays it to the end once").accessibilityIdentifier("open season")
                    }
                }
                if let race { Text(race).detailed() }
            }
        }
        Panel(odds.title) {
            Lines(slice.rows) { row in
                RaceRow(line: row, figure: odds.figure(row), odds: odds)
            }
        }
        if let bowl = slice.bowl {
            Panel(bowl.name) {
                Lines(bowl.rows) { row in
                    TeamLine(team: row.team, detail: row.team.owner, said: [Spoken.figure(row.p.text)]) { RowFigures(row.p.text) }
                }
            }
        }
        if !slice.rows.isEmpty { Panel("Bracket") { Onward(slice.set ? "See the Bracket" : "See the Bracket So Far", to: .bracket) } }
        // ESPN has no way back to the seasons before.
        if league.asked?.provider != .espn { Panel { Onward("Past Champions", to: .champions) } }
    }
}
