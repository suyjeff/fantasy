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
        PageHead {
            VStack(spacing: 2) {
                Text("Every game left, played once\(isPicked ? " with your picks" : "").")
                if let words = tally.words { Text(words).accessibilityIdentifier("tally") }
            }
            .detailed().multilineTextAlignment(.center).frame(maxWidth: .infinity)
        }
        if let champion = slice.champion {
            let final = SeasonWords.final(slice)
            ChampionCard(team: champion, title: "Simulated Champion", line: final.map { "Beat \($0.loser.name) in the final" }, score: final.map { "\($0.scores.winner)–\($0.scores.loser)" })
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
        let (games, notes) = (SeasonWords.games(slice), SeasonWords.notes(slice))
        if !games.isEmpty || !notes.isEmpty {
            GroupTitle("Key Games and Streaks")
            ForEach(Array(games.enumerated()), id: \.offset) { _, game in
                Level(game.heading)
                ScorePair(side(game.winner, game.scores.winner, won: true), side(game.loser, game.scores.loser), small: true, titled: true)
                    .said("\(game.winner.name) beat \(game.loser.name), \(game.scores.winner) to \(game.scores.loser)")
                    .onPage()
            }
        }
        if !notes.isEmpty {
            Panel {
                Lines(notes) { story in
                    HStack(alignment: .top, spacing: 12) {
                        Crest(team: story.a)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(SeasonWords.heading(story)).detailed()
                            Text(WeekWords.text(story.parts)).textRole(.body)
                        }
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .padding(.vertical, 8)
                    .said(Spoken.sentence([SeasonWords.heading(story), WeekWords.text(story.parts)]))
                }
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

    private func side(_ team: TeamRef, _ score: String, won: Bool = false) -> ScoreSide {
        ScoreSide(id: team.id.rawValue, name: team.name, picture: team.picture, mine: team.mine, score: score, kind: .final, won: won)
    }
}
