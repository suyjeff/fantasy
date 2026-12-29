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
            let scores = Scores(week), games = WeekWords.games(week, .live)
            GameSides(week: week).padding(.top, 4).padding(.bottom, 14)
            VStack(spacing: 0) {
                ForEach(games, id: \.key) { game in
                    SoftLine()
                    GameLine(game: game, scores: scores)
                }
            }
            // The card has its own room under the last.
            .padding(.bottom, -16)
        }
    }
}

/// All of the week's, a card each, by how far along they are. Whose the two columns are is said once, over them all.
struct GamesTray: View {
    let league: League

    var body: some View {
        Asked(league, about: .games) {
            let week = try await league.ask(.week)
            return GameRow.State.allCases.contains { !WeekWords.games(week, $0).isEmpty } ? week : nil
        } content: { week in
            TrayPage("NFL Games", shows: .games) {
                let scores = Scores(week)
                GameSides(week: week).padding(.horizontal, Card.margin + Card.inset).padding(.top, 8).padding(.bottom, 12)
                ForEach([(GameRow.State.live, "Playing Now"), (.pre, "Still to Play"), (.final, "Final")], id: \.1) { state, title in
                    let games = WeekWords.games(week, state)
                    if !games.isEmpty {
                        GroupTitle(title)
                        ForEach(games, id: \.key) { GameLine(game: $0, scores: scores, isCard: true).onPage() }
                    }
                }
            }
        }
    }
}

/// What everyone in the week's games has.
private struct Scores {
    private let all: [PlayerID: Score]

    init(_ week: WeekSlice) { all = Dictionary(week.playing.map { ($0.player.id, $0.score) }, uniquingKeysWith: { first, _ in first }) }

    subscript(_ player: PlayerRef) -> Score? { all[player.id] }
}

/// The two teams whose players are in the games' two columns. At the accessibility sizes there is one column, and no use for them.
private struct GameSides: View {
    let week: WeekSlice
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        if !size.isAccessibilitySize, let match = week.matchup {
            let (you, them) = match.a.team.mine ? (match.a.team, match.b.team) : (match.b.team, match.a.team)
            HStack(spacing: 16) {
                HStack(spacing: 8) {
                    Crest(team: you, size: 24)
                    Text(you.name)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                HStack(spacing: 8) {
                    Text(them.name)
                    Crest(team: them, size: 24)
                }
                .frame(maxWidth: .infinity, alignment: .trailing)
            }
            .textRole(.label)
            .foregroundStyle(Ink.words)
            .lineLimit(1)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(you.name) against \(them.name)")
        }
    }
}

/// A game: how far along it is, the two NFL teams, and under them whoever is in it, yours down the left and your opponent's down
/// the right. Every score is in one of two columns that meet in the middle, a team's over its players', with their points in line.
private struct GameLine: View {
    let game: GameRow
    let scores: Scores
    var isCard = false
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        let swing = WeekWords.swing(game)
        Opens(
            .game(game.key),
            said: Spoken.sentence([
                WeekWords.title(game), WeekWords.when(game), players("your players", game.mine), players("your opponent’s", game.theirs),
                swing.map { "plus or minus \(Spoken.figure($0.replacingOccurrences(of: "±", with: ""))) win odds" },
            ]), press: isCard ? .tile : .row
        ) {
            if isCard {
                lines.padding(.vertical, 18).padding(.horizontal, Card.inset).ground(.panel, in: RoundedRectangle(cornerRadius: Card.radius, style: .continuous))
            } else {
                lines.padding(.vertical, 16)
            }
        }
    }

    private var lines: some View {
        VStack(spacing: 10) {
            HStack(spacing: 5) {
                if game.state == .live { LiveDot() }
                Text(when)
            }
            .detailed()
            .fixedSize()
            if size.isAccessibilitySize {
                VStack(spacing: 10) {
                    team(game.away, game.awayScore, trails: false)
                    team(game.home, game.homeScore, trails: false)
                    ForEach(game.mine + game.theirs) { player($0, trails: false) }
                }
            } else {
                HStack(alignment: .top, spacing: 18) {
                    column(game.away, game.awayScore, game.mine, trails: false)
                    column(game.home, game.homeScore, game.theirs, trails: true)
                }
            }
        }
    }

    /// "Sun" of "Sun, Dec 7": what follows is on the game's own page.
    private var when: String { WeekWords.when(game).split(separator: ",").first.map(String.init) ?? "" }
    private func players(_ whose: String, _ players: [PlayerRef]) -> String? { players.isEmpty ? nil : "\(whose) \(WeekWords.names(players))" }

    private func column(_ name: String, _ score: Int?, _ players: [PlayerRef], trails: Bool) -> some View {
        VStack(spacing: 10) {
            team(name, score, trails: trails)
            ForEach(players) { player($0, trails: trails) }
        }
        .frame(maxWidth: .infinity, alignment: .top)
    }

    /// Once it is over the loser's is the quieter one.
    private func team(_ name: String, _ score: Int?, trails: Bool) -> some View {
        let lost = WeekWords.winner(game).map { $0 != name } ?? false
        return ScoreLine(trails: trails) {
            Jersey(name, size: 34).grows()
        } name: {
            Text(name).textRole(.title)
        } score: {
            if let score { Text("\(score)").textRole(.large, quiet: lost).contentTransition(.numericText()) }
        }
        .foregroundStyle(lost ? Ink.detail : .words)
    }

    private func player(_ him: PlayerRef, trails: Bool) -> some View {
        ScoreLine(trails: trails, tenths: true) {
            Face(player: him, size: 28, marked: false)
        } name: {
            Text(him.brief).textRole(.detail).minimumScaleFactor(0.75)
        } score: {
            if let score = scores[him] { ScoreText(score, role: .smallFigure, dotted: false) }
        }
        .foregroundStyle(Ink.words)
    }
}

/// A picture at the outer edge, a name beside it, and a score at the inner one. Whole points end where the others have their
/// decimal point.
private struct ScoreLine<Picture: View, Name: View, Points: View>: View {
    let trails: Bool
    var tenths = false
    @ViewBuilder let picture: Picture
    @ViewBuilder let name: Name
    @ViewBuilder let score: Points
    @Environment(\.dynamicTypeSize) private var size
    @ScaledMetric(relativeTo: .footnote) private var width = 48.0
    @ScaledMetric(relativeTo: .body) private var edge = 34.0

    var body: some View {
        HStack(spacing: 6) {
            if trails { figure }
            HStack(spacing: 8) {
                if !trails { picture.frame(minWidth: edge) }
                name.lineLimit(size.isAccessibilitySize ? 2 : 1).frame(maxWidth: .infinity, alignment: trails ? .trailing : .leading)
                if trails { picture.frame(minWidth: edge) }
            }
            if !trails { figure }
        }
        .frame(minHeight: 32)
    }

    private var figure: some View {
        HStack(alignment: .firstTextBaseline, spacing: 0) {
            score
            if !tenths { Text(".0").textRole(.smallFigure).hidden() }
        }
        .lineLimit(1)
        .fixedSize()
        .frame(width: width, alignment: .trailing)
    }
}
