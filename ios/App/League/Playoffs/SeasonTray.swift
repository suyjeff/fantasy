import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// The rest of the season played out once, of the thousands the odds are counted from, under whatever is picked on the race, and another as often as you like.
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
            TrayPage("Simulated Season", shows: .season) { page(slice) }
        }
        .sensoryFeedback(.impact, trigger: counted)
    }

    @ViewBuilder private func page(_ slice: PlayedSeasonSlice) -> some View {
        PageHead {
            Text("One way the rest of the season could go\(app.whatIf.map { WhatIfWords.untouched($0) ? "" : ", with your picks" } ?? "").")
                .detailed().multilineTextAlignment(.center).frame(maxWidth: .infinity)
        }
        if let champion = slice.champion { ChampionCard(team: champion, line: SeasonWords.final(slice)) }
        if let mine = slice.mine {
            Panel("Your Season") {
                StatGrid([
                    StatItem("Record", mine.record),
                    StatItem("Playoffs", mine.in ? "#\(mine.seed) seed" : "Missed", tone: mine.in ? .pos : .neg),
                ])
                if let yours = slice.stories.first(where: { $0.kind == .you }) { Text(WeekWords.text(yours.parts)).textRole(.prose).fixedSize(horizontal: false, vertical: true) }
            }
        }
        PageHead {
            Button("Simulate Again") { seed = Int.random(in: 0..<1_000_000_000) }.contentAction(wide: true).accessibilityIdentifier("again")
            if let words = tally.words { Text(words).detailed().multilineTextAlignment(.center).frame(maxWidth: .infinity).accessibilityIdentifier("tally") }
        }
        let told = SeasonWords.told(slice)
        if !told.isEmpty {
            Panel("How It Got There") {
                VStack(alignment: .leading, spacing: 18) { ForEach(Array(told.enumerated()), id: \.offset) { story($0.element) } }
                    .padding(.vertical, 6)
            }
        }
        Panel("Final Standings") {
            VStack(spacing: 0) {
                ForEach(Array(slice.standings.enumerated()), id: \.element.team.id) { index, row in
                    TeamLine(place: row.seed, team: row.team, detail: row.team.owner, said: [row.record, row.in ? "in" : "out"]) {
                        RowFigures(row.record)
                    }
                    .padding(.vertical, 8)
                    if row.in, slice.standings.indices.contains(index + 1), !slice.standings[index + 1].in { PlayoffLine() }
                }
            }
        }
    }

    /// When it was and what kind of thing, and then what happened.
    private func story(_ story: PlayedSeasonSlice.Story) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Crest(team: story.a, size: 40)
            VStack(alignment: .leading, spacing: 4) {
                Text(SeasonWords.heading(story)).detailed()
                Text(WeekWords.text(story.parts)).textRole(.prose).fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}
