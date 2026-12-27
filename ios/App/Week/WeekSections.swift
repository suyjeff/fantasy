import Design
import Screens
import Slices
import SwiftUI

/// One of Week's sections, whichever the order puts here.
struct WeekSectionView: View {
    let section: WeekSection
    let week: WeekSlice

    var body: some View {
        switch section {
        case .reveal:
            if let reveal = WeekWords.reveal(week.reveal, week.phase) { RevealPanel(reveal: reveal) }
        case .last:
            if let last = week.last { LastPanel(last: last) }
        case .matchup:
            if let row = week.matchup {
                HeroPanel(row.round ?? "Your Matchup") {
                    Opens(.matchup(row.a.team.id, row.b.team.id), said: spoken(row)) { MatchupHeader(row: row, decidedBy: week.decidedBy) }
                }
            }
        case .decision:
            if let move = WeekWords.moves(week.moves).next {
                DecisionCard(move: move)
            } else {
                Panel("Next Decision") { Text("Nothing to decide").detailed() }
            }
        case .playing:
            Panel("Your Players") { Lines(WeekWords.mine(week.playing)) { PlayingRow(playing: $0) } }
        case .playoffs:
            if let playoffs = week.playoffs { PlayoffsPanel(playoffs: playoffs, shown: week.matchup != nil) }
        case .stakes:
            Panel("At Stake") { ForEach(WeekWords.stakes(week.stakes), id: \.label) { LabeledContent($0.label, value: $0.value) } }
                .labeledContentStyle(.figure)
        case .moves:
            Panel("Moves and News") { Lines(WeekWords.moves(week.moves).rest) { MoveRow(move: $0) } }
        case .injuries:
            Panel("Injuries") { Lines(week.injuries) { InjuryRow(injury: $0) } }
        case .next:
            if let next = week.next { NextPanel(next: next) }
        case .others:
            Panel("Other Matchups") { Lines(week.others) { OtherRow(row: $0) } }
        case .games:
            Panel("NFL Games") { Lines(week.games) { GameLine(game: $0) } }
        case .champion:
            if let champion = week.champion { ChampionPanel(champion: champion) }
        case .warnings:
            Panel("Missing Data") { Lines(week.warnings) { Text($0).detailed().frame(maxWidth: .infinity, alignment: .leading) } }
        }
    }

    private func spoken(_ row: MatchupRow) -> String {
        Spoken.sentence([
            MatchupHeader.spoken(row.a, over: row.over), "against", MatchupHeader.spoken(row.b, over: row.over),
            WeekWords.decided(week.decidedBy, over: row.over),
        ])
    }
}

/// The week's Power Rank, locked until it drops, and then the way into its reveal.
private struct RevealPanel: View {
    let reveal: WeekWords.Reveal
    @Environment(AppModel.self) private var app
    @Environment(\.revealSpace) private var space

    var body: some View {
        Panel {
            if let week = reveal.week {
                Button {
                    app.reveal = RevealShown(week: week, seen: reveal.detail == "Seen")
                } label: {
                    HStack {
                        line(.unlock)
                        Spacer(minLength: 8)
                        IconImage(.forward, size: 18)
                    }
                    .frame(minHeight: 44)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.row)
                .accessibilityLabel(Spoken.sentence([reveal.title, reveal.detail]))
                .accessibilityIdentifier("reveal \(week)")
                .revealSource(in: space)
            } else {
                line(.lock)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(Spoken.sentence([reveal.title, "Locked", reveal.detail.replacingOccurrences(of: " · ", with: ", ")]))
                    .accessibilityAddTraits(.isStaticText)
            }
        }
    }

    private func line(_ icon: Icon) -> some View {
        HStack(spacing: 12) {
            IconImage(icon, size: 22).foregroundStyle(Color.ink(.detail)).frame(minWidth: 28)
            VStack(alignment: .leading, spacing: 2) {
                Text(reveal.title).textRole(.sectionHeader)
                Text(reveal.detail).detailed()
            }
        }
    }
}

private struct LastPanel: View {
    let last: LastResult

    var body: some View {
        Panel {
            if let opponent = last.opponent {
                Opens(.team(opponent.id), said: Spoken.sentence(["Week \(last.week) result", spoken, "against \(opponent.name)"])) { line(opponent) }
            } else {
                line(nil).accessibilityElement(children: .ignore).accessibilityLabel(Spoken.sentence(["Week \(last.week) result", spoken])).accessibilityAddTraits(.isStaticText)
            }
        }
    }

    private func line(_ opponent: TeamRef?) -> some View {
        Beside(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text("Week \(last.week) Result").textRole(.sectionHeader)
                if let opponent { Text("vs \(opponent.name)").detailed() }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Text(WeekWords.result(last)).textRole(.rowFigure).lineLimit(1).toned(last.result == .win ? .pos : last.result == .loss ? .neg : .neutral)
        }
    }

    private var spoken: String {
        let result = last.result.map { $0 == .win ? "Won" : $0 == .loss ? "Lost" : "Tied" }
        return Spoken.sentence([result, "\(last.mine.text) to \(last.theirs.text)"])
    }
}

extension MoveLine {
    /// "Start Diggs over Smith, plus 2.4 in week 13".
    fileprivate var spoken: String {
        let of = worthOf.map { $0.hasPrefix("wk ") ? "in week \($0.dropFirst(3))" : $0 == "per wk" ? "a week" : $0 }
        return Spoken.sentence([WeekWords.text(parts), worth.map { [Spoken.figure($0.text), of].compactMap { $0 }.joined(separator: " ") }])
    }
}

/// The one thing to decide next, on a tint of its own among the page's sections, opening what it takes to decide it.
private struct DecisionCard: View {
    let move: MoveLine
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        InsightCard(icon, urgent: urgent) {
            if let route = WeekWords.route(move) {
                Opens(route, said: said) { words }
            } else {
                words.accessibilityElement(children: .ignore).accessibilityLabel(said).accessibilityAddTraits(.isStaticText)
            }
        }
    }

    /// The name of it is the start of the sentence, heavier, and what it is worth stands at the end.
    private var words: some View {
        Beside(alignment: .firstTextBaseline, spacing: 12) {
            Text("\(Text("Next Decision: ").fontWeight(.semibold))\(WeekWords.text(move.parts))")
                .textRole(.prose).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
            if let worth = move.worth {
                VStack(alignment: size.isAccessibilitySize ? .leading : .trailing, spacing: 0) {
                    Text(worth.text).textRole(.rowFigure)
                    if let of = move.worthOf { Text(of).textRole(.rowDetail) }
                }
                .lineLimit(1)
                .fixedSize(horizontal: !size.isAccessibilitySize, vertical: false)
            }
        }
    }

    private var said: String { Spoken.sentence(["Next decision", move.spoken]) }
    /// Somebody hurt or on bye is a warning; the rest is a chance.
    private var urgent: Bool { move.kind == .cover || move.kind == .bye || move.kind == .fill }
    private var icon: Icon { urgent ? .alert : .tip }
}

/// One move or piece of news, opening whoever it is about.
private struct MoveRow: View {
    let move: MoveLine
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        if let route = WeekWords.route(move) {
            Opens(route, said: move.spoken) { line }
        } else {
            line.accessibilityElement(children: .ignore).accessibilityLabel(move.spoken).accessibilityAddTraits(.isStaticText)
        }
    }

    private var line: some View {
        Beside(alignment: .firstTextBaseline, spacing: 12) {
            Text(WeekWords.text(move.parts)).textRole(.prose).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
            if let worth = move.worth {
                VStack(alignment: size.isAccessibilitySize ? .leading : .trailing, spacing: 2) {
                    RowFigures(worth.text, under: move.worthOf, tone: move.tone.drawn)
                }
                .fixedSize(horizontal: !size.isAccessibilitySize, vertical: false)
            }
        }
    }
}

private struct PlayingRow: View {
    let playing: PlayingNow

    var body: some View {
        PlayerLine(
            playing.player, tag: playing.slot, detail: playing.line ?? playing.game,
            said: [
                playing.score.spoken, playing.clock, live ? "heading for \(Spoken.figure(playing.expect.text))" : nil,
                WeekWords.spoken(game: playing.game).replacingOccurrences(of: " · ", with: ", "), playing.line,
            ]
        ) {
            ScoreText(playing.score)
            if live {
                // Where he's heading. The clock is in the tray.
                Text(playing.expect.text).textRole(.detailFigure).foregroundStyle(Color.ink(.detail)).lineLimit(1)
            } else {
                GameStateTag(playing.score.kind.drawn)
            }
        }
        .scores(live ? playing.score.value.n : nil, of: playing.player.id)
    }

    private var live: Bool { playing.score.kind == .live }
}

private struct PlayoffsPanel: View {
    let playoffs: PlayoffHead
    /// Your game is on the page already.
    let shown: Bool

    var body: some View {
        Panel(shown ? playoffs.sub : playoffs.heading) {
            if let place = playoffs.where { Text(place).textRole(.rowName) }
            LabeledContent("Title odds", value: playoffs.title.text).labeledContentStyle(.figure)
        }
    }
}

private struct InjuryRow: View {
    let injury: InjuryLine

    var body: some View {
        PlayerLine(
            injury.player, detail: injury.starting ? "Starting" : "Bench",
            said: [injury.status, injury.play.isNone ? nil : "\(Spoken.figure(injury.play.text)) to play", injury.starting ? "starting" : "on your bench"]
        ) {
            Text(injury.status).textRole(.rowDetail).toned(injury.player.out ? .neg : .warn)
            if !injury.play.isNone {
                Text("\(injury.play.text) to play").detailed()
            }
        }
    }
}

private struct NextPanel: View {
    let next: NextGame

    var body: some View {
        Panel("Week \(next.week)") {
            TeamLine(team: next.opponent, detail: next.opponent.owner, said: next.win.isNone ? [] : ["\(Spoken.figure(next.win.text)) to win"]) {
                if !next.win.isNone { RowFigures(next.win.text, under: "to win") }
            }
        }
    }
}

/// Two teams, one over the other, each with a score and odds.
private struct OtherRow: View {
    let row: MatchupRow
    @ScaledMetric(relativeTo: .body) private var odds = 52.0

    var body: some View {
        Opens(
            .matchup(row.a.team.id, row.b.team.id),
            said: Spoken.sentence([row.round, MatchupHeader.spoken(row.a, over: row.over), "against", MatchupHeader.spoken(row.b, over: row.over)])
        ) {
            VStack(alignment: .leading, spacing: 4) {
                line(row.a)
                line(row.b)
            }
        }
    }

    private func line(_ side: SideScore) -> some View {
        Beside {
            HStack(spacing: 8) {
                Crest(team: side.team, size: 24)
                Text(side.team.name).textRole(.rowName)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            HStack(spacing: 10) {
                ScoreText(side.score)
                if !side.win.isNone { Text(side.win.text).textRole(.rowFigure).foregroundStyle(Color.ink(.detail)).lineLimit(1).frame(minWidth: odds, alignment: .trailing) }
            }
        }
    }
}

private struct GameLine: View {
    let game: GameRow

    var body: some View {
        let swing = WeekWords.swing(game)
        Opens(
            .game(game.key),
            said: Spoken.sentence([
                WeekWords.title(game), WeekWords.when(game), players("yours", game.mine), players("theirs", game.theirs),
                swing.map { "moves your odds \(Spoken.figure($0))" },
            ])
        ) {
            ListRow(WeekWords.title(game), detail: playing.isEmpty ? nil : playing) {} figures: {
                if game.state == .pre { Text(game.day).detailed() } else { GameStateTag(game.state == .live ? .live : .final, clock: game.clock) }
                if let swing { Text("\(swing) swing").textRole(.detailFigure) }
            }
        }
    }

    private var playing: String { [players("Yours", game.mine), players("Theirs", game.theirs)].compactMap { $0 }.joined(separator: " · ") }

    private func players(_ whose: String, _ players: [PlayerRef]) -> String? {
        players.isEmpty ? nil : "\(whose): \(WeekWords.names(players))"
    }
}

/// Last season, still here to look at.
private struct ChampionPanel: View {
    let champion: ChampionHead

    var body: some View {
        if let team = champion.champion {
            ChampionCard(team: team)
        }
        Panel("Final Standings") {
            Lines(rest) { place in
                TeamLine(team: place.team, detail: place.team.owner, said: [place.place]) { RowFigures(place.place) }
            }
        }
    }

    private var rest: [Place] { champion.places.filter { $0.team.id != champion.champion?.id } }
}
