import Design
import Screens
import Slices
import SwiftUI

/// One of Week's sections, whichever the order puts here.
struct WeekSectionView: View {
    let section: WeekSection
    let week: WeekSlice
    @Environment(AppModel.self) private var app

    var body: some View {
        switch section {
        case .reveal:
            if let reveal = WeekWords.reveal(week.reveal, week.phase) { RevealBanner(reveal: reveal) }
        case .last:
            if let last = week.last { LastPanel(last: last) }
        case .matchup:
            if let row = week.matchup {
                if let round = row.round { GroupTitle(round) }
                Opens(.matchup(row.a.team.id, row.b.team.id), said: Spoken.sentence([MatchupHeader.spoken(row), WeekWords.decided(week.decidedBy, over: row.over)]), press: .tile) {
                    MatchupHeader(row: row)
                }
                .onPage()
                // The score over the tab bar is this one again.
                .onScrollVisibilityChange(threshold: 0.4) { app.sight(matchup: $0) }
                .onDisappear { app.sight(matchup: false, moving: false) }
            }
        case .decision:
            if let move = WeekWords.moves(week.moves).next {
                DecisionBanner(move: move)
            }
        case .playing:
            Panel("Your Starters") {
                if let mine = [week.matchup?.a, week.matchup?.b].compactMap({ $0 }).first(where: \.team.mine) { StillOn(side: mine, over: week.matchup?.over == true) }
            } content: { Lines(WeekWords.mine(week.playing)) { PlayingRow(playing: $0) } }
        case .playoffs:
            if let playoffs = week.playoffs { PlayoffsPanel(playoffs: playoffs, hasGame: week.matchup != nil, hasStakes: !WeekWords.stakes(week.stakes).isEmpty) }
        case .stakes:
            if let stakes = week.stakes { StakesPanel(title: "Your \(stakes.label.capitalized)", stakes: stakes) }
        case .moves:
            Panel("Suggested Moves and News") { Lines(WeekWords.moves(week.moves).rest) { MoveRow(move: $0) } }
        case .injuries:
            Panel("Injuries") { Lines(week.injuries) { InjuryRow(injury: $0) } }
        case .next:
            if let next = week.next { NextPanel(next: next) }
        case .others:
            GroupTitle("Other Matchups")
            ForEach(Array(week.others.enumerated()), id: \.offset) { _, row in
                Opens(.matchup(row.a.team.id, row.b.team.id), said: MatchupHeader.spoken(row), press: .tile) {
                    ScorePair(ScoreSide(row.a, in: row), ScoreSide(row.b, in: row), small: true)
                }
                .onPage()
            }
        case .games:
            GamesList(week: week)
        case .champion:
            if let champion = week.champion { ChampionPanel(champion: champion, season: week.season) }
        case .warnings:
            Panel("Missing Data") { Reasons(week.warnings.map { Reason($0, .warn) }) }
        }
    }
}

/// The week's Power Rank: when it comes out, and then the way into its reveal.
private struct RevealBanner: View {
    let reveal: WeekWords.Reveal
    @Environment(AppModel.self) private var app
    @Environment(\.revealSpace) private var space

    var body: some View {
        if let week = reveal.week {
            Button {
                app.reveal = RevealShown(week: week, seen: reveal.seen)
            } label: {
                Banner(reveal.seen ? "Replay \(reveal.title)" : "See the \(reveal.title)", icon: reveal.seen ? .replay : .trophy)
            }
            .buttonStyle(.tile)
            .accessibilityLabel(Spoken.sentence([reveal.title, reveal.seen ? "Replay" : reveal.detail]))
            .accessibilityIdentifier("reveal \(week)")
            .revealSource(in: space)
            .onPage()
        } else {
            RevealTime(title: reveal.title, drops: reveal.detail)
        }
    }
}

/// When a Power Rank comes out: "Tue 6 AM ET", its day over its time.
struct RevealTime: View {
    let title: String
    let drops: String

    var body: some View {
        let parts = drops.split(separator: " ", maxSplits: 1).map(String.init)
        Banner(title, icon: .clock, stat: parts.first, unit: parts.count > 1 ? parts[1] : nil).onPage()
    }
}

private struct LastPanel: View {
    let last: LastResult

    var body: some View {
        Panel("Week \(last.week) Result") {
            if let opponent = last.opponent {
                Opens(.team(opponent.id), said: Spoken.sentence([result, score, "against \(opponent.name)"])) {
                    ListRow(opponent.name, detail: result) { Crest(team: opponent) } figures: { RowFigures(score, tone: tone) }
                }
            } else {
                FigureRow(result ?? "Final", score, tone: tone)
            }
        }
    }

    private var score: String { "\(last.mine.text)–\(last.theirs.text)" }
    private var tone: Tone { last.result == .win ? .pos : last.result == .loss ? .neg : .neutral }
    private var result: String? { last.result.map { $0 == .win ? "You won" : $0 == .loss ? "You lost" : "You tied" } }
}

extension MoveLine {
    /// "Start Diggs over Smith, plus 2.4 points".
    fileprivate var spoken: String {
        let of = worthOf.map { $0 == "pts" ? "points" : $0 == "pts/wk" ? "points a week" : $0 }
        return Spoken.sentence([WeekWords.text(parts), worth.map { [Spoken.figure($0.text), of].compactMap { $0 }.joined(separator: " ") }])
    }
    /// Somebody hurt or on bye is a warning; the rest is a chance.
    fileprivate var urgent: Bool { kind == .cover || kind == .bye || kind == .fill }
}

/// The one thing to decide next, opening what it takes to decide it.
private struct DecisionBanner: View {
    let move: MoveLine

    var body: some View {
        let said = Spoken.sentence(["Suggested move", move.spoken])
        Group {
            if let route = WeekWords.route(move) {
                Opens(route, said: said, press: .tile) { banner }
            } else {
                banner.said(said)
            }
        }
        .onPage()
    }

    private var banner: some View {
        Banner(WeekWords.text(move.parts), icon: move.urgent ? .alert : .tip, stat: move.worth?.text, unit: move.worthOf, urgent: move.urgent)
    }
}

/// One move or piece of news, opening whoever it is about.
private struct MoveRow: View {
    let move: MoveLine

    var body: some View {
        if let route = WeekWords.route(move) {
            Opens(route, said: move.spoken) { line }
        } else {
            line.said(move.spoken)
        }
    }

    private var line: some View {
        HStack(alignment: .top, spacing: 12) {
            MoveFaces(move: move)
            Beside(alignment: .top, spacing: 12) {
                Text(WeekWords.text(move.parts)).textRole(.body).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
                if let worth = move.worth {
                    if let of = move.worthOf {
                        VStack(alignment: .trailing, spacing: 0) { RowFigures(worth.text, unit: of, tone: move.tone.drawn) }.fixedSize()
                    } else {
                        // How old it is.
                        Text(worth.text).textRole(.smallFigure, quiet: true).foregroundStyle(Ink.detail).fixedSize()
                    }
                }
            }
            .frame(minHeight: 40)
        }
        .multilineTextAlignment(.leading)
        .padding(.vertical, 8)
    }
}

/// Who a move is about: whoever comes in over whoever goes out, or him alone.
private struct MoveFaces: View {
    let move: MoveLine

    var body: some View {
        if let one = move.in, let other = move.out {
            ZStack {
                Face(player: other, size: 26, marked: false).frame(width: 44, height: 44, alignment: .topLeading)
                Face(player: one, size: 32, marked: false).background { Circle().fill(Ink.panel).padding(-2) }.frame(width: 44, height: 44, alignment: .bottomTrailing)
            }
            .grows()
        } else if let him = move.in ?? move.out {
            Face(player: him, size: 44)
        }
    }
}

/// How many of a team's starters are on now, or are still to play.
struct StillOn: View {
    let side: SideScore
    let over: Bool

    var body: some View {
        if let words = WeekWords.toPlay(side, over: over).first {
            HStack(spacing: 5) {
                if side.playing > 0 { LiveDot() }
                Text(words)
            }
            .fixedSize()
        }
    }
}

/// One of your starters, with what he has and where it is heading.
struct PlayingRow: View {
    let playing: PlayingNow

    var body: some View {
        PlayerLine(
            playing.player, detail: playing.line ?? [playing.game, live ? playing.clock : nil].compactMap { $0 }.joined(separator: ", "),
            said: [
                playing.score.spoken, playing.clock, live ? "projected final \(Spoken.figure(playing.expect.text))" : nil, WeekWords.spoken(game: playing.game), playing.line,
            ]
        ) {
            ScoreText(playing.score)
            if live { Text(playing.expect.text).textRole(.smallFigure, quiet: true).foregroundStyle(Ink.detail).lineLimit(1) }
        }
        .scores(live ? playing.score.value.n : nil, of: playing.player.id)
    }

    private var live: Bool { playing.score.kind == .live }
}

/// Odds as they are, and what a win and a loss make them.
struct StakesPanel: View {
    let title: String
    let stakes: Stake?

    var body: some View {
        let lines = WeekWords.stakes(stakes)
        if !lines.isEmpty {
            Panel(title) { StatCells(lines.map { StatItem($0.label, $0.value) }) }
        }
    }
}

private struct PlayoffsPanel: View {
    let playoffs: PlayoffHead
    /// Your game is on the page already.
    let hasGame: Bool
    /// Your title odds are too.
    let hasStakes: Bool

    var body: some View {
        if playoffs.where != nil || !hasStakes {
            Panel(hasGame ? playoffs.sub : playoffs.heading) {
                if let place = playoffs.where { Text(place).textRole(.body).fixedSize(horizontal: false, vertical: true) }
                if !hasStakes { FigureRow("Title odds", playoffs.title.text) }
            }
        }
    }
}

private struct InjuryRow: View {
    let injury: InjuryLine

    var body: some View {
        PlayerLine(
            injury.player, detail: "\(injury.status), \(injury.starting ? "starting" : "on your bench")",
            said: [injury.status, injury.play.isNone ? nil : "\(Spoken.figure(injury.play.text)) to play", injury.starting ? "starting" : "on your bench"]
        ) {
            if !injury.play.isNone { RowFigures(injury.play.text, unit: "to play", tone: injury.player.out ? .neg : .warn) }
        }
    }
}

private struct NextPanel: View {
    let next: NextGame

    var body: some View {
        Panel("Week \(next.week) Matchup") {
            TeamLine(team: next.opponent, detail: next.opponent.owner, said: next.win.isNone ? [] : ["\(Spoken.figure(next.win.text)) to beat them"]) {
                if !next.win.isNone { RowFigures(next.win.text, unit: "to beat") }
            }
        }
    }
}

/// Last season, still here to look at.
private struct ChampionPanel: View {
    let champion: ChampionHead
    let season: String

    var body: some View {
        if let team = champion.champion { ChampionCard(team: team, title: "\(season) Champion") }
        Panel("Final Standings") {
            Lines(rest) { place in
                TeamLine(team: place.team, detail: place.team.owner, said: [place.place]) { RowFigures(place.place) }
            }
        }
    }

    private var rest: [Place] { champion.places.filter { $0.team.id != champion.champion?.id } }
}
