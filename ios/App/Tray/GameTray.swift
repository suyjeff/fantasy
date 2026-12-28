import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// One NFL game: its score or what's expected, and everyone in it that somebody in the league starts.
struct GameTray: View {
    let key: GameID
    let league: League

    var body: some View {
        Asked(league, about: .game(key)) {
            try await league.ask(.game, GameArg(key))
        } content: { slice in
            TrayPage("\(slice.game.away) at \(slice.game.home)", shows: .game(slice.game.key)) { GamePage(slice: slice) }
        }
    }
}

private struct GamePage: View {
    let slice: GameSlice

    var body: some View {
        let game = slice.game
        Pair(.full, themes: (.team(game.away), .team(game.home))) { place in
            if place == .first {
                side(game.away, game.awayScore, slice.awayTotal, won: WeekWords.winner(game) == game.away)
            } else {
                side(game.home, game.homeScore, slice.homeTotal, won: WeekWords.winner(game) == game.home)
            }
        }
        .onPage()
        let (when, swing) = (WeekWords.when(game), WeekWords.swing(game))
        if game.state != .final {
            Panel {
                FigureRow(slice.networks.isEmpty ? game.state == .live ? "Clock" : "Kickoff" : slice.networks.joined(separator: ", "), when)
                if let swing { FigureRow("Your win odds", swing) }
            }
        }
        if !slice.players.isEmpty {
            Panel("Starters") {
                if game.state == .final { Text(when) }
            } content: {
                Lines(slice.players) { GamePlayer(player: $0, over: game.state == .final) }
            }
        }
    }

    /// Its jersey beside what it has scored or is expected to, which is lighter, and under both its city.
    @ViewBuilder private func side(_ team: String, _ score: Int?, _ expected: Slices.Figure, won: Bool) -> some View {
        Outward(spacing: 12) {
            Jersey(team, size: 58).grows()
            Text(score.map(String.init) ?? expected.text)
                .textRole(.hero, quiet: score == nil)
                .foregroundStyle(score == nil ? Ink.detail : Ink.words)
                .contentTransition(.numericText())
                .lineLimit(1).minimumScaleFactor(0.6)
                .accessibilityLabel(score.map { "\($0) points" } ?? "Projected \(Spoken.figure(expected.text))")
        }
        Outward {
            Text(TeamColor.name(team)).textRole(.title).lineLimit(1).minimumScaleFactor(0.8)
            if won { WonMark() }
        }
        .padding(.top, 8)
    }
}

private struct GamePlayer: View {
    let player: GameSlice.Player
    let over: Bool

    var body: some View {
        PlayerLine(
            player.player, detail: player.line ?? player.player.pos,
            said: [
                player.team?.name, player.score.spoken, player.line, over || player.low.isNone ? nil : "from \(Spoken.figure(player.low.text)) to \(Spoken.figure(player.high.text))",
                swings ? "plus or minus \(Spoken.figure(player.swing.text.replacingOccurrences(of: "±", with: ""))) win odds" : nil,
            ]
        ) {
            HStack(spacing: 8) {
                if let team = player.team { Crest(team: team, size: 24) }
                ScoreText(player.score)
            }
            if swings {
                Text("\(player.swing.text) win odds").textRole(.detail).foregroundStyle(Ink.detail).lineLimit(1)
            } else if !over, !player.low.isNone {
                Text("\(player.low.text)–\(player.high.text)").textRole(.smallFigure, quiet: true).foregroundStyle(Ink.detail).lineLimit(1)
            }
        }
    }

    private var swings: Bool { !over && !player.swing.isNone }
}
