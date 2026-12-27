import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// A round once it is played: its results, and what they did to everyone's title odds.
struct RecapTray: View {
    let round: Int
    let league: League

    var body: some View {
        Asked(league, about: .recap(round)) {
            guard let slice = try await league.ask(.roundRecap, RoundRecapArg(round: round)), slice.done else { return nil }
            return slice
        } content: { (slice: RoundRecapSlice) in
            TrayPage(slice.name, shows: .recap(round)) { RecapPage(slice: slice) }
        }
    }
}

private struct RecapPage: View {
    let slice: RoundRecapSlice

    var body: some View {
        if let champion = slice.champion { ChampionCard(team: champion) }
        GroupTitle("Results")
        ForEach(slice.games) { game in
            if game.upset { Level("Upset") }
            ResultPair(game: game)
        }
        if slice.champion == nil, !slice.title.isEmpty {
            Panel("Title Odds") {
                Lines(slice.title) { odds in
                    let change = BracketWords.change(odds)
                    TeamLine(
                        team: odds.team, detail: odds.was.map { "Was \($0.text)" },
                        said: ["\(Spoken.figure(odds.now.text)) to win the title", change.map { "\($0 > 0 ? "up" : "down") \(abs($0))" }]
                    ) {
                        RowFigures(odds.now.text)
                        if let change { Text(WhatIfWords.change(change)).textRole(.detailFigure).toned(change > 0 ? .pos : .neg) }
                    }
                }
            }
        }
    }
}
