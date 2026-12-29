import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// The NFL games that are on now with somebody of yours or your opponent's in them, and the way to the week's others. Before and
/// after, there is nothing to watch, and it isn't on the page.
struct GamesPanel: View {
    let week: WeekSlice
    @Environment(AppModel.self) private var app

    var body: some View {
        Panel("NFL Games") {
            Button { app.trail.open(.games) } label: { Pill("See All", opens: true) }
                .buttonStyle(.plain)
                .accessibilityLabel("See All NFL Games")
                .accessibilityIdentifier("open games")
        } content: {
            GameLines(week: week, games: WeekWords.games(week, .live))
        }
    }
}

/// All of the week's, by how far along they are.
struct GamesTray: View {
    let league: League

    var body: some View {
        Asked(league, about: .games) {
            let week = try await league.ask(.week)
            return GameRow.State.allCases.contains { !WeekWords.games(week, $0).isEmpty } ? week : nil
        } content: { week in
            TrayPage("NFL Games", shows: .games) {
                ForEach([(GameRow.State.live, "Playing Now"), (.pre, "Still to Play"), (.final, "Final")], id: \.1) { state, title in
                    let games = WeekWords.games(week, state)
                    if !games.isEmpty { Panel(title) { GameLines(week: week, games: games) } }
                }
            }
        }
    }
}

/// Games on one card, under the two teams whose players are in their two columns.
private struct GameLines: View {
    let week: WeekSlice
    let games: [GameRow]
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        let scores = Dictionary(week.playing.map { ($0.player.id, $0.score) }, uniquingKeysWith: { first, _ in first })
        // At the accessibility sizes there is one column, and no use for its name.
        if !size.isAccessibilitySize, let match = week.matchup {
            let (you, them) = match.a.team.mine ? (match.a.team, match.b.team) : (match.b.team, match.a.team)
            HStack(spacing: 16) {
                HStack(spacing: 7) {
                    Crest(team: you, size: 22)
                    Text(you.name)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                HStack(spacing: 7) {
                    Text(them.name)
                    Crest(team: them, size: 22)
                }
                .frame(maxWidth: .infinity, alignment: .trailing)
            }
            .textRole(.label)
            .lineLimit(1)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(you.name) against \(them.name)")
            .padding(.bottom, 10)
            SoftLine()
        }
        ForEach(Array(games.enumerated()), id: \.element.key) { index, game in
            if index > 0 { SoftLine() }
            GameLine(game: game, scores: scores)
        }
        .padding(.bottom, -6)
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

/// Two NFL teams by their jerseys and their letters, each with its score once there is one, and how far along it is between.
private struct GameScore: View {
    let game: GameRow

    var body: some View {
        HStack(spacing: 8) {
            side(game.away, game.awayScore, trails: false)
            HStack(spacing: 5) {
                if game.state == .live { LiveDot() }
                // "Sun" of "Sun, Dec 7": what follows is on the game's own page.
                Text(WeekWords.when(game).split(separator: ",").first.map(String.init) ?? "").detailed()
            }
            .fixedSize()
            side(game.home, game.homeScore, trails: true)
        }
        .lineLimit(1)
        .frame(minHeight: 44)
        // Any larger, and the row is wider than the screen.
        .grows()
    }

    /// Once it is over the loser's is the quieter one.
    private func side(_ team: String, _ score: Int?, trails: Bool) -> some View {
        let lost = WeekWords.winner(game).map { $0 != team } ?? false
        let parts = HStack(spacing: 8) {
            if !trails { Jersey(team, size: 34) }
            if trails, let score { figure(score, lost) }
            Text(team).textRole(.title)
            if !trails, let score { figure(score, lost) }
            if trails { Jersey(team, size: 34) }
        }
        return parts.foregroundStyle(lost ? Ink.detail : .words).frame(maxWidth: .infinity, alignment: trails ? .trailing : .leading)
    }
    private func figure(_ score: Int, _ lost: Bool) -> some View {
        Text("\(score)").textRole(.large, quiet: lost).contentTransition(.numericText())
    }
}
