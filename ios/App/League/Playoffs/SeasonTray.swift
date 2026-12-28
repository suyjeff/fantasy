import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// The rest of the season played out once, of the thousands the odds are counted from, under whatever is picked, and another
/// as often as you like.
struct SeasonTray: View {
    let league: League
    @Environment(AppModel.self) private var app
    @State private var seed = Int.random(in: 0..<1_000_000_000)
    @State private var tally = SeasonWords.Tally()
    /// The last one counted: asking again for the same season doesn't count it twice.
    @State private var counted: Int?

    var body: some View {
        Asked(league, about: .season, again: seed) {
            let slice = try await league.ask(.playSeason, PlaySeasonArg(seed: seed, under: app.whatIf))
            if let slice, counted != seed {
                counted = seed
                tally.add(slice)
            }
            return slice
        } content: { (slice: PlayedSeasonSlice) in
            TrayPage("Simulated Season", shows: .season) { SeasonPage(slice: slice, tally: tally, isPicked: app.whatIf.map { !WhatIfWords.untouched($0) } ?? false) }
                .safeAreaBar(edge: .bottom, spacing: 0) {
                    Button("Play Again") { seed = Int.random(in: 0..<1_000_000_000) }.contentAction(main: true, wide: true).accessibilityIdentifier("again").onPage()
                }
        }
        .feels(.tap, counted)
    }
}

private struct SeasonPage: View {
    let slice: PlayedSeasonSlice
    let tally: SeasonWords.Tally
    /// Some results are yours and not chance's.
    let isPicked: Bool

    var body: some View {
        Banner(tally.words ?? "Every game left, played out once\(isPicked ? " with your picks" : "")", icon: .book).accessibilityIdentifier("tally").onPage()
        if let final = SeasonWords.final(slice) {
            FinalCard(final: final)
        } else if let champion = slice.champion {
            ChampionCard(team: champion, title: "Simulated Champion")
        }
        if let mine = slice.mine {
            Panel {
                VStack(alignment: .leading, spacing: 16) {
                    HStack(spacing: 12) {
                        if let team = slice.standings.first(where: { $0.team.mine })?.team { Crest(team: team, size: 44) }
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Your Season").textRole(.title).accessibilityAddTraits(.isHeader)
                            if let yours = slice.stories.first(where: { $0.kind == .you }), !yours.parts.isEmpty { Text(WeekWords.text(yours.parts)).detailed() }
                        }
                        .fixedSize(horizontal: false, vertical: true)
                    }
                    StatCells([StatItem("Record", mine.record), StatItem("Seed", Figures.place(mine.seed)), StatItem("Playoffs", mine.in ? "Made" : "Missed", tone: mine.in ? .pos : .neg)])
                }
            }
        }
        let moments = SeasonWords.moments(slice)
        if !moments.isEmpty {
            Panel("Key Moments") {
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(Array(moments.enumerated()), id: \.offset) { index, moment in MomentLine(moment: moment, last: index == moments.count - 1) }
                }
                .padding(.top, 6)
            }
        }
        Panel("Final Standings") {
            Text("Record")
        } content: {
            VStack(spacing: 0) {
                ForEach(Array(slice.standings.enumerated()), id: \.element.team.id) { index, row in
                    TeamLine(place: row.seed, team: row.team, said: [row.record, row.in ? "in the playoffs" : "missed the playoffs"]) { RowFigures(row.record) }
                    if row.in, slice.standings.indices.contains(index + 1), !slice.standings[index + 1].in { Cutoff("Playoff cutoff") }
                }
            }
        }
    }
}

/// The game for the title, on gold: the two who played it facing each other, the cup on whoever won.
private struct FinalCard: View {
    let final: SeasonWords.Game
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        VStack(spacing: 16) {
            Text("Championship").textRole(.title).accessibilityAddTraits(.isHeader)
            let layout = size.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 16)) : AnyLayout(HStackLayout(alignment: .top, spacing: 6))
            layout {
                side(final.winner, final.scores.winner, won: true)
                Text("vs").lettering(14)
                    .frame(width: 36, height: 36)
                    .background(Ink.onGold.opacity(0.13), in: .circle)
                    // Level with the pictures.
                    .padding(.top, size.isAccessibilitySize ? 0 : 20)
                    .dynamicTypeSize(...DynamicTypeSize.large)
                    .accessibilityHidden(true)
                side(final.loser, final.scores.loser, won: false)
            }
        }
        .foregroundStyle(Ink.onGold)
        .padding(18)
        .frame(maxWidth: .infinity)
        .background(Ink.gold, in: .rect(cornerRadius: Card.radius, style: .continuous))
        .onPage()
    }

    private func side(_ team: TeamRef, _ score: String, won: Bool) -> some View {
        Opens(.team(team.id), said: Spoken.sentence([team.name, won ? "champion" : "runner-up", "\(Spoken.figure(score)) points"]), press: .tile) {
            VStack(spacing: 0) {
                Crest(team: team, size: 76)
                    .overlay(alignment: .bottomTrailing) {
                        if won {
                            IconImage(.trophy, size: 20).foregroundStyle(Ink.gold)
                                .frame(width: 36, height: 36)
                                .background(Ink.onGold, in: .circle)
                                .overlay { Circle().stroke(Ink.gold, lineWidth: 3) }
                                .offset(x: 11, y: 9)
                                .dynamicTypeSize(...DynamicTypeSize.large)
                        }
                    }
                Text(team.name).textRole(won ? .title : .body).nameLines(team.name, size.isAccessibilitySize ? 4 : 2).minimumScaleFactor(0.8).padding(.top, 14)
                Text(score).textRole(.hero, quiet: !won).lineLimit(1).minimumScaleFactor(0.7).padding(.top, 2)
            }
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity)
        }
    }
}

/// Something that happened on the way, on a line down the season: when, what kind of thing it was, and the game or how it went.
private struct MomentLine: View {
    let moment: SeasonWords.Moment
    let last: Bool
    @ScaledMetric(relativeTo: .footnote) private var line = 28.0

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Beside(spacing: 12) {
                Text(moment.when).textRole(.label).frame(maxWidth: .infinity, alignment: .leading)
                Pill(moment.kind, tone: tone)
            }
            .frame(minHeight: line)
            if let game = moment.game {
                side(game.winner, game.scores.winner, won: true)
                side(game.loser, game.scores.loser, won: false)
            } else {
                HStack(alignment: .top, spacing: 10) {
                    Crest(team: moment.story.a, size: 24)
                    Text(WeekWords.text(moment.story.parts)).textRole(.body).fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .padding(.bottom, last ? 0 : 22)
        .padding(.leading, 26)
        .background(alignment: .topLeading) {
            VStack(spacing: 6) {
                Circle().fill(Ink.accent).frame(width: 10, height: 10)
                if !last { Capsule().fill(Ink.words.opacity(0.14)).frame(width: 2) }
            }
            .frame(width: 10)
            .padding(.top, line / 2 - 5)
            .padding(.bottom, last ? 0 : -(line / 2 - 11))
        }
        .said(moment.spoken)
    }

    private var tone: Tone {
        switch moment.story.kind {
        case .upset: .warn
        case .streak: .pos
        case .slump: .neg
        default: .neutral
        }
    }

    private func side(_ team: TeamRef, _ score: String, won: Bool) -> some View {
        HStack(spacing: 10) {
            Crest(team: team, size: 24)
            Text(team.name).textRole(won ? .title : .body).lineLimit(2).frame(maxWidth: .infinity, alignment: .leading)
            Text(score).textRole(.figure, quiet: !won).fixedSize()
        }
        .foregroundStyle(won ? Ink.words : .detail)
        .frame(minHeight: 30)
    }
}
