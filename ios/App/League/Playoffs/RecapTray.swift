import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// A round once it is played: who went on and by how much, and what it did to the title race.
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
        if let champion = slice.champion {
            Panel {
                Opens(.team(champion.id), said: "\(champion.name) won it") {
                    HStack(spacing: 12) {
                        Crest(team: champion, size: 56)
                        VStack(alignment: .leading, spacing: 4) {
                            Text(champion.name).textRole(.trayTitle)
                            Tag("Champion", tone: .accent, icon: .league)
                        }
                    }
                }
            }
        }
        Panel("Results") {
            ForEach(slice.games) { BracketTile(game: $0, note: BracketWords.result($0)) }
        }
        if slice.champion == nil, !slice.title.isEmpty {
            Panel("Title Odds Now") {
                Lines(slice.title) { odds in
                    let change = BracketWords.change(odds)
                    TeamLine(
                        place: nil, team: odds.team, detail: odds.was.map { "was \($0.text)" } ?? odds.team.owner,
                        said: ["\(Spoken.figure(odds.now.text)) to win it", change.map { "\($0 > 0 ? "up" : "down") \(abs($0))" }]
                    ) {
                        Text(odds.now.text).textRole(.rowFigure).lineLimit(1)
                        if let change { Text(WhatIfWords.change(change)).textRole(.detailFigure).toned(change > 0 ? .pos : .neg) }
                    }
                }
            }
        }
    }
}
