import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// The bracket, round by round.
struct BracketTray: View {
    let league: League

    var body: some View {
        Asked(league, about: .bracket) {
            let slice = try await league.ask(.bracket)
            return slice.winners == nil && slice.losers == nil ? nil : slice
        } content: { (slice: BracketSlice) in
            TrayPage("Bracket", shows: .bracket) { BracketPage(slice: slice) }
        }
    }
}

private struct BracketPage: View {
    let slice: BracketSlice
    @State private var bowl = false

    var body: some View {
        if let draw = bowl ? slice.losers ?? slice.winners : slice.winners ?? slice.losers {
            Panel {
                if let winners = slice.winners, let losers = slice.losers {
                    OptionMenu("Bracket", selection: $bowl, options: [.init(false, winners.name), .init(true, losers.name)])
                }
                if let who = draw.who { Text(who).detailed() }
                if let champion = draw.champion {
                    Opens(.team(champion.id), said: "\(champion.name) won it") {
                        HStack(spacing: 12) {
                            Crest(team: champion, size: 48)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(champion.name).textRole(.rowName)
                                Tag("Champion", tone: .accent, icon: .league)
                            }
                        }
                    }
                }
            }
            ForEach(Array(draw.rounds.enumerated()), id: \.offset) { index, round in
                Panel(round.name) {
                    if let weeks = BracketWords.weeks(round) { Text(weeks).detailed() }
                    ForEach(round.games) { BracketTile(game: $0) }
                    if !round.byes.isEmpty { Text("Bye: \(TradeWords.list(round.byes.map(\.name)))").textRole(.rowDetail) }
                    if !bowl, BracketWords.isOver(round) { Onward("Round Recap", to: .recap(index), said: "\(round.name) recap") }
                }
            }
        }
        if !slice.places.isEmpty {
            Panel("Final Places") {
                Lines(slice.places) { place in
                    Opens(.team(place.team.id), said: "\(place.place), \(place.team.name)") {
                        HStack(spacing: 10) {
                            Crest(team: place.team)
                            Text(place.team.name).textRole(.rowName)
                            Spacer(minLength: 8)
                            Text(place.place).detailed()
                        }
                    }
                }
            }
        }
    }
}

/// One game: its two sides, one over the other.
struct BracketTile: View {
    let game: BracketGame
    /// Said under it in place of its label.
    var note: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            side(game.a)
            side(game.b)
            HStack(spacing: 6) {
                if game.state == .live { Tag("Live", tone: .accent) }
                if game.upset { Tag("Upset", tone: .warn) }
                Text(note ?? game.label).detailed()
            }
        }
        .tiled()
    }

    @ViewBuilder private func side(_ side: BracketSide) -> some View {
        let figure = BracketWords.figure(side, in: game)
        if let team = side.team {
            let won = game.winner == team.id
            Opens(.team(team.id), said: Spoken.sentence([side.seed.map { "\($0) seed" }, team.name, figure.map(Spoken.figure), won ? "won" : nil])) {
                line(side, figure) {
                    Crest(team: team)
                    Text(team.name).textRole(.rowName).fontWeight(won ? .bold : nil)
                    if won { IconImage(.check, size: 16).toned(.pos) }
                }
                .opacity(game.winner != nil && !won ? 0.7 : 1)
            }
        } else {
            line(side, figure) {
                Text(BracketWords.side(side)).textRole(.rowDetail)
                if let likely = side.likely { Text("likely \(likely.name)").detailed() }
            }
            .frame(minHeight: 44)
            .accessibilityElement(children: .combine)
        }
    }

    private func line(_ side: BracketSide, _ figure: String?, @ViewBuilder _ content: () -> some View) -> some View {
        HStack(spacing: 8) {
            if let seed = side.seed { Text("\(seed)").textRole(.detailFigure).foregroundStyle(Color.ink(.detail)).frame(minWidth: 18, alignment: .trailing) }
            content()
            Spacer(minLength: 8)
            if let figure { Text(figure).textRole(.rowFigure).lineLimit(1) }
        }
    }
}
