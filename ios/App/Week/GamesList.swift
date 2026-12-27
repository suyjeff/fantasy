import Design
import Screens
import Slices
import SwiftUI

/// The NFL's games with somebody of yours or your opponent's in them, by how far along they are.
struct GamesList: View {
    let week: WeekSlice
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        let games = week.games.filter { !$0.mine.isEmpty || !$0.theirs.isEmpty }
        let scores = Dictionary(week.playing.map { ($0.player.id, $0.score) }, uniquingKeysWith: { first, _ in first })
        if !games.isEmpty {
            PageHead {
                VStack(alignment: .leading, spacing: 2) {
                    Text("NFL Games").textRole(.title).accessibilityAddTraits(.isHeader)
                    // Whose players are in which column, all the way down.
                    if !size.isAccessibilitySize, let you = week.matchup.map({ $0.a.team.mine ? $0.a.team : $0.b.team }), let them = week.matchup.map({ $0.a.team.mine ? $0.b.team : $0.a.team }) {
                        HStack(spacing: 16) {
                            Text(you.name).frame(maxWidth: .infinity, alignment: .leading)
                            Text(them.name).frame(maxWidth: .infinity, alignment: .trailing)
                        }
                        .detailed()
                        .lineLimit(1)
                    }
                }
                .padding(.horizontal, Card.inset)
            }
            .padding(.top, 8)
            ForEach([(GameRow.State.live, "Playing Now"), (.pre, "Still to Play"), (.final, "Final")], id: \.1) { state, title in
                let these = games.filter { $0.state == state }
                if !these.isEmpty {
                    Panel(title) {
                        ForEach(Array(these.enumerated()), id: \.element.key) { index, game in
                            if index > 0 { WavyLine().padding(.vertical, 4) }
                            GameLine(game: game, scores: scores)
                        }
                    }
                }
            }
        }
    }
}

/// A game's score, and under it whoever is in it: yours down the left, your opponent's down the right.
private struct GameLine: View {
    let game: GameRow
    let scores: [PlayerID: Score]
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        let swing = WeekWords.swing(game)
        Opens(
            .game(game.key),
            said: Spoken.sentence([
                WeekWords.title(game), WeekWords.when(game), players("your players", game.mine), players("your opponent’s", game.theirs),
                swing.map { "plus or minus \(Spoken.figure($0.replacingOccurrences(of: "±", with: ""))) win odds" },
            ])
        ) {
            VStack(spacing: 4) {
                GameScore(game: game)
                if size.isAccessibilitySize {
                    column(game.mine + game.theirs, trails: false)
                } else {
                    HStack(alignment: .top, spacing: 16) {
                        column(game.mine, trails: false)
                        column(game.theirs, trails: true)
                    }
                }
            }
            .padding(.vertical, 6)
        }
    }

    private func column(_ players: [PlayerRef], trails: Bool) -> some View {
        VStack(spacing: 0) { ForEach(players) { Spot(player: $0, score: scores[$0.id], trails: trails) } }.frame(maxWidth: .infinity, alignment: .top)
    }
    private func players(_ whose: String, _ players: [PlayerRef]) -> String? { players.isEmpty ? nil : "\(whose) \(WeekWords.names(players))" }
}

/// Two NFL teams and their score, with how far along it is between.
private struct GameScore: View {
    let game: GameRow

    var body: some View {
        HStack(spacing: 8) {
            HStack(spacing: 10) {
                Jersey(game.away, size: 40)
                score(game.awayScore, of: game.away)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            HStack(spacing: 5) {
                if game.state == .live { LiveDot() }
                // "Sun" of "Sun, Dec 7": what follows is on the game's own page.
                Text(WeekWords.when(game).split(separator: ",").first.map(String.init) ?? "").detailed()
            }
            .fixedSize()
            HStack(spacing: 10) {
                score(game.homeScore, of: game.home)
                Jersey(game.home, size: 40)
            }
            .frame(maxWidth: .infinity, alignment: .trailing)
        }
        .lineLimit(1)
        .frame(minHeight: 44)
        // Any larger, and the row is wider than the screen.
        .grows()
    }

    /// Once it is over the loser's is the quieter one.
    @ViewBuilder private func score(_ score: Int?, of team: String) -> some View {
        let lost = WeekWords.winner(game).map { $0 != team } ?? false
        if let score { Text("\(score)").textRole(.large, quiet: lost).foregroundStyle(lost ? Ink.detail : .words).contentTransition(.numericText()) }
    }
}
