import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// One of Week's sections, whichever the order puts here.
struct WeekSectionView: View {
    let section: WeekSection
    let week: WeekSlice
    let league: League
    @Environment(AppModel.self) private var app

    var body: some View {
        switch section {
        case .reveal:
            if let reveal = WeekWords.reveal(week.reveal, week.phase) { RevealBanner(reveal: reveal) }
        case .last:
            if let last = week.last { LastPanel(last: last, me: app.me) }
        case .matchup:
            if let row = week.matchup {
                Opens(.matchup(row.a.team.id, row.b.team.id), said: Spoken.sentence([MatchupHeader.spoken(row), WeekWords.decided(week.decidedBy, over: row.over)]), press: .tile) {
                    MatchupHeader(row: row)
                }
                .onPage()
            }
        case .playing:
            Panel("Your Starters") {
                if let mine = [week.matchup?.a, week.matchup?.b].compactMap({ $0 }).first(where: \.team.mine) { StillOn(side: mine, over: week.matchup?.over == true) }
            } content: { Lines(WeekWords.mine(week.playing)) { PlayingRow(playing: $0) } }
        case .plays: PlaysPanel(league: league)
        case .playoffs:
            if let playoffs = week.playoffs { PlayoffsPanel(playoffs: playoffs, hasGame: week.matchup != nil) }
        case .moves:
            Panel("Suggested Moves") { Lines(WeekWords.moves(week.moves).toDo, divided: true) { MoveRow(move: $0) } }
        case .news:
            Panel("News", badge: .init(.news, .neutral), side: { EmptyView() }) { Lines(WeekWords.moves(week.moves).news, divided: true) { MoveRow(move: $0) } }
        case .injuries:
            Panel("Injuries") {
                if week.injuries.contains(where: { !$0.play.isNone }) { Text("chance to play").accessibilityHidden(true) }
            } content: { Lines(week.injuries) { InjuryRow(injury: $0) } }
        case .next:
            NextMatchups(games: week.next)
        case .others:
            GroupTitle("Other Matchups")
            ForEach(Array(week.others.enumerated()), id: \.offset) { _, row in
                Opens(.matchup(row.a.team.id, row.b.team.id), said: MatchupHeader.spoken(row), press: .tile) {
                    ScorePair(ScoreSide(row.a, in: row), ScoreSide(row.b, in: row), small: true)
                }
                .onPage()
            }
        case .games:
            GamesPanel(week: week)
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
                Signpost(reveal.title, detail: reveal.seen ? nil : reveal.detail, icon: .trophy, end: reveal.seen ? .replay : .forward).signCard()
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

/// When a Power Rank comes out: "Out Tue 6 AM ET".
struct RevealTime: View {
    let title: String
    let drops: String

    var body: some View { Signpost(title, detail: "Out \(drops)", icon: .clock).signCard().said(Spoken.sentence([title, "out \(drops)"])).onPage() }
}

/// How your last game went: the two of you and your scores, with the cup beside whoever won.
private struct LastPanel: View {
    let last: LastResult
    let me: TeamRef?

    var body: some View {
        if let me, let opponent = last.opponent {
            Opens(.team(opponent.id), said: Spoken.sentence(["Week \(last.week)", result, score, "against \(opponent.name)"]), press: .tile) {
                Panel("Week \(last.week) Result") {
                    if let result { Text(result).textRole(.label).toned(tone) }
                } content: {
                    PastPair(side(me, last.mine, won: last.result == .win), side(opponent, last.theirs, won: last.result == .loss))
                }
            }
        } else {
            Panel("Week \(last.week) Result") { FigureRow(result ?? "Final", score, tone: tone) }
        }
    }

    private func side(_ team: TeamRef, _ score: Slices.Figure, won: Bool) -> ScoreSide {
        ScoreSide(id: team.id.rawValue, name: team.name, picture: team.picture, mine: team.mine, score: score.text, kind: .final, won: won)
    }
    private var score: String { "\(last.mine.text)–\(last.theirs.text)" }
    private var tone: Tone { last.result == .win ? .pos : last.result == .loss ? .neg : .neutral }
    private var result: String? { last.result.map { $0 == .win ? "You won" : $0 == .loss ? "You lost" : "You tied" } }
}

extension MoveLine {
    /// "Start Diggs, Over Smith at WR, plus 2.4 points".
    fileprivate var spoken: String { Spoken.sentence([title, why, gain]) }
    fileprivate var gain: String? {
        let of = worthOf.map { $0 == "pts" ? "points" : $0 == "pts/wk" ? "points a week" : $0 }
        return worth.map { [Spoken.figure($0.text), of].compactMap { $0 }.joined(separator: " ") }
    }
    /// Somebody hurt this week is a warning; the rest is a chance.
    fileprivate var urgent: Bool { kind == .cover || kind == .fill }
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
        ListRow(move.title) {
            MoveFaces(move: move)
        } detail: {
            if let why = move.why {
                if move.urgent {
                    HStack(alignment: .firstTextBaseline, spacing: 5) {
                        IconImage(.alert, size: 14, relativeTo: .footnote).alignmentGuide(.firstTextBaseline) { $0[.bottom] - 2 }
                        Text(Wrap.facts(why)).fixedSize(horizontal: false, vertical: true)
                    }
                    .textRole(.detail)
                    .toned(.warn)
                } else {
                    RowNote(why)
                }
            }
        } figures: {
            if let worth = move.worth {
                if let of = move.worthOf {
                    RowFigures(worth.text, unit: of, tone: move.tone.drawn)
                } else {
                    // How old it is.
                    Text(worth.text).textRole(.detail).foregroundStyle(Ink.detail)
                }
            }
        }
    }
}

/// Who a move is about: whoever comes in over whoever goes out, or him alone.
private struct MoveFaces: View {
    let move: MoveLine

    var body: some View {
        if let one = move.in, let other = move.out {
            TwoFaces(front: one, back: other)
        } else if let him = move.in ?? move.out {
            Face(player: him)
        }
    }
}

/// How many of a team's starters are on now, or are still to play.
struct StillOn: View {
    let side: SideScore
    let over: Bool
    /// VoiceOver says whose they are, where two teams have one each.
    var named = false

    var body: some View {
        if let words = WeekWords.toPlay(side, over: over).first {
            HStack(spacing: 5) {
                if side.playing > 0 { LiveDot() }
                Text(words).accessibilityLabel(named ? "\(side.team.name), \(words)" : words)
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

/// A team's odds as they are at the title's end, and under it the two ways this week's game can go, each with what it makes them.
struct StakesPanel: View {
    let title: String
    let stakes: Stake?
    let mine: Bool

    var body: some View {
        if let odds = WeekWords.stakes(stakes) {
            Panel(title) {
                Text(odds.now).textRole(.title).foregroundStyle(Ink.words).accessibilityLabel(Spoken.figure(odds.now))
            } content: {
                let ways = [odds.win.map { way(mine ? "If you win" : "If they win", $0) }, odds.loss.map { way(mine ? "If you lose" : "If they lose", $0) }]
                if ways.contains(where: { $0 != nil }) { StatCells(ways.compactMap { $0 }, nested: true) }
            }
        }
    }

    private func way(_ label: String, _ way: WeekWords.Way) -> StatItem {
        let (tone, said): (Tone, String) = switch way.change {
        case .up: (.pos, "up")
        case .down: (.neg, "down")
        case .little: (.warn, "about the same")
        }
        return StatItem(label, way.odds, tone: tone, said: Spoken.sentence([label, Spoken.figure(way.odds), said]))
    }
}

/// The same for you, on your team's pages.
struct YourStakes: View {
    let league: League

    var body: some View { if let stakes = league.week?.slice.stakes { StakesPanel(title: WeekWords.title(stakes), stakes: stakes, mine: true) } }
}

private struct PlayoffsPanel: View {
    let playoffs: PlayoffHead
    /// Your game is on the page already, and is what counts now.
    let hasGame: Bool

    var body: some View {
        let title = hasGame || playoffs.title.isNone ? nil : playoffs.title.text
        if playoffs.where != nil || title != nil {
            Panel(hasGame ? playoffs.sub : playoffs.heading) {
                if let place = playoffs.where { Text(place).textRole(.body).fixedSize(horizontal: false, vertical: true) }
                if let title { FigureRow("Title odds", title) }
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
            if !injury.play.isNone { RowFigures(injury.play.text, tone: injury.player.out ? .neg : .warn) }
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
