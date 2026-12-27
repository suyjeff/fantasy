import Design
import Screens
import Slices
import SwiftUI

/// The NFL's games with somebody of yours or your opponent's in them, by how far along they are. Yours are filled.
struct GamesList: View {
    let week: WeekSlice

    var body: some View {
        let games = week.games.filter { !$0.mine.isEmpty || !$0.theirs.isEmpty }
        let scores = Dictionary(week.playing.map { ($0.player.id, $0.score) }, uniquingKeysWith: { first, _ in first })
        if !games.isEmpty {
            GroupTitle("NFL Games") {
                HStack(spacing: 14) {
                    Key(mine: true, "Yours")
                    if let them = week.matchup.map({ $0.a.team.mine ? $0.b.team : $0.a.team }) { Key(mine: false, them.name) }
                }
            }
            ForEach([(GameRow.State.live, "Playing Now"), (.pre, "Still to Play"), (.final, "Final")], id: \.1) { state, title in
                let these = games.filter { $0.state == state }
                if !these.isEmpty { Panel(title) { Lines(these) { GameLine(game: $0, scores: scores) } } }
            }
        }
    }
}

/// Which colour is whose.
private struct Key: View {
    let mine: Bool
    let name: String

    init(mine: Bool, _ name: String) { (self.mine, self.name) = (mine, name) }

    var body: some View {
        HStack(spacing: 5) {
            Capsule().fill(mine ? Ink.hero : Ink.panel).overlay { if !mine { Capsule().strokeBorder(Ink.detail.opacity(0.5), lineWidth: 1) } }.frame(width: 16, height: 10)
            Text(name).lineLimit(1)
        }
        .accessibilityElement(children: .combine)
    }
}

/// A game's score, and under each of its teams whoever plays for it.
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
            VStack(spacing: 8) {
                GameScore(game: game)
                if size.isAccessibilitySize {
                    VStack(spacing: 4) { chips(game.mine, mine: true); chips(game.theirs, mine: false) }
                } else {
                    let (away, home) = (at(game.away), at(game.home))
                    HStack(alignment: .top, spacing: 6) {
                        if away.isEmpty { Spacer(minLength: 96) } else { column(game.away) }
                        if home.isEmpty { Spacer(minLength: 96) } else { column(game.home) }
                    }
                }
            }
            .padding(.vertical, 10)
        }
    }

    private func column(_ team: String) -> some View {
        VStack(spacing: 4) {
            chips(game.mine.filter { $0.nfl == team }, mine: true)
            chips(game.theirs.filter { $0.nfl == team }, mine: false)
        }
        .frame(maxWidth: .infinity)
    }
    private func chips(_ players: [PlayerRef], mine: Bool) -> some View {
        ForEach(players) { PlayerCapsule(player: $0, score: scores[$0.id], mine: mine) }
    }
    private func at(_ team: String) -> [PlayerRef] { (game.mine + game.theirs).filter { $0.nfl == team } }
    private func players(_ whose: String, _ players: [PlayerRef]) -> String? { players.isEmpty ? nil : "\(whose) \(WeekWords.names(players))" }
}

/// Two NFL teams and their score, with how far along it is between.
private struct GameScore: View {
    let game: GameRow

    var body: some View {
        HStack(spacing: 8) {
            HStack(spacing: 8) {
                TeamDisc(game.away)
                score(game.awayScore)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            HStack(spacing: 5) {
                if game.state == .live { LiveDot() }
                // "Sun" of "Sun, Dec 7": what follows is on the game's own page.
                Text(WeekWords.when(game).split(separator: ",").first.map(String.init) ?? "").detailed()
            }
            .fixedSize()
            HStack(spacing: 8) {
                score(game.homeScore)
                TeamDisc(game.home)
            }
            .frame(maxWidth: .infinity, alignment: .trailing)
        }
        .lineLimit(1)
        // Any larger, and the row is wider than the screen.
        .grows()
    }

    @ViewBuilder private func score(_ score: Int?) -> some View {
        if let score { Text("\(score)").textRole(.lead).contentTransition(.numericText()) }
    }
}

/// A player as small as he goes with his picture. His points give way before his name does.
private struct PlayerCapsule: View {
    let player: PlayerRef
    let score: Score?
    let mine: Bool

    var body: some View {
        HStack(spacing: 8) {
            Face(player: player, size: 28)
            ViewThatFits(in: .horizontal) {
                if let score {
                    HStack(spacing: 6) {
                        name
                        Spacer(minLength: 0)
                        ScoreText(score, role: .detailFigure)
                    }
                }
                name.frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .padding(.leading, 6)
        .padding(.trailing, 12)
        .frame(maxWidth: .infinity, minHeight: 40)
        .ground(mine ? .hero : .box, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
    }

    private var name: some View { Text(player.unit ? player.nfl ?? player.short : player.short).textRole(.compact).lineLimit(1).minimumScaleFactor(0.85) }
}
