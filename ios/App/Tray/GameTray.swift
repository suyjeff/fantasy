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
        HeroPanel {
            Faceoff { place in
                if place == .first { side(slice.game.away, slice.game.awayScore, slice.awayTotal) } else { side(slice.game.home, slice.game.homeScore, slice.homeTotal) }
            }
            Text(([WeekWords.when(slice.game)] + (slice.game.state == .final ? [] : slice.networks)).joined(separator: " · ")).detailed().multilineTextAlignment(.center).frame(maxWidth: .infinity)
            if let source { Text(source).detailed().multilineTextAlignment(.center).frame(maxWidth: .infinity) }
            if let swing = WeekWords.swing(slice.game) { LabeledContent("Moves your odds", value: swing).labeledContentStyle(.figure) }
        }
        if !slice.players.isEmpty {
            Panel("Starters") { Lines(slice.players) { GamePlayer(player: $0, over: slice.game.state == .final) } }
        }
    }

    private func side(_ team: String, _ score: Int?, _ expected: Slices.Figure) -> some View {
        VStack(spacing: 6) {
            Text(team).textRole(.trayTitle)
            if let score {
                ScoreText("\(score)", slice.game.state == .live ? .live : .final, role: .heroScore)
                if !expected.isNone { Text("Expected \(expected.text)").detailed() }
            } else {
                ScoreText(expected.text, .projected, role: .heroScore)
            }
        }
        .padding(.top, 14)
    }

    private var source: String? {
        switch slice.totalFrom {
        case .market: "Expected points from the betting lines"
        case .projection: "Expected points from projections"
        case nil: nil
        }
    }
}

private struct GamePlayer: View {
    let player: GameSlice.Player
    let over: Bool

    var body: some View {
        PlayerLine(
            player.player, detail: [player.team?.name, player.line].compactMap { $0 }.joined(separator: " · "),
            said: [
                player.team?.name, player.score.spoken, player.line,
                over ? nil : "from \(Spoken.figure(player.low.text)) to \(Spoken.figure(player.high.text))",
                swings ? "swings \(Spoken.figure(player.swing.text))" : nil,
            ]
        ) {
            ScoreText(player.score)
            if swings {
                Text("\(player.swing.text) swing").textRole(.detailFigure).foregroundStyle(Color.ink(.detail))
            } else if !over, !player.low.isNone {
                Text("\(player.low.text) to \(player.high.text)").textRole(.detailFigure).foregroundStyle(Color.ink(.detail))
            }
        }
    }

    private var swings: Bool { !over && !player.swing.isNone }
}
