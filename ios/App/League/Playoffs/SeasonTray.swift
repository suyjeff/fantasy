import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// One season of the thousands played to its end, under whatever is picked on the race, and another as often as you like.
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
            TrayPage("One Season", shows: .season) { page(slice) }
        }
        .sensoryFeedback(.impact, trigger: counted)
    }

    @ViewBuilder private func page(_ slice: PlayedSeasonSlice) -> some View {
        Panel {
            if let champion = slice.champion {
                Opens(.team(champion.id), said: "\(champion.name) won it") {
                    HStack(spacing: 12) {
                        Crest(team: champion, size: 56)
                        VStack(alignment: .leading, spacing: 4) {
                            Text(champion.mine ? "You Won It All" : champion.name).textRole(.trayTitle)
                            Tag("Champion", tone: .accent, icon: .league)
                        }
                    }
                }
            }
            if let mine = slice.mine { LabeledContent("You", value: SeasonWords.mine(mine)).labeledContentStyle(.figure) }
            Beside {
                Button("Play Another") { seed = Int.random(in: 0..<1_000_000_000) }.contentAction().accessibilityIdentifier("again")
                if let words = tally.words { Text(words).detailed().accessibilityIdentifier("tally") }
            }
            Text("One of thousands the odds are counted from\(app.whatIf.map { WhatIfWords.untouched($0) ? "" : ", with your picks" } ?? "")").detailed()
        }
        Panel("How It Went") {
            Lines(slice.stories) { story in
                HStack(alignment: .top, spacing: 10) {
                    Crest(team: story.a, size: 36)
                    VStack(alignment: .leading, spacing: 2) {
                        HStack(spacing: 6) {
                            Tag(SeasonWords.kind(story.kind), tone: tone(story.kind))
                            if story.when.caseInsensitiveCompare(SeasonWords.kind(story.kind)) != .orderedSame { Text(story.when).detailed() }
                        }
                        Text(WeekWords.text(story.parts)).textRole(.rowDetail).fixedSize(horizontal: false, vertical: true)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityElement(children: .combine)
            }
        }
        Panel("Final Standings") {
            Lines(slice.standings) { row in
                TeamLine(place: row.seed, team: row.team, detail: row.team.owner, said: [row.record, row.in ? "in" : "out"]) {
                    Text(row.record).textRole(.rowFigure).lineLimit(1)
                    Text(row.in ? "In" : "Out").textRole(.rowDetail).toned(row.in ? .pos : .neutral, neutral: Color.ink(.detail))
                }
            }
        }
    }

    private func tone(_ kind: PlayedSeasonSlice.Story.Kind) -> Tone {
        switch kind {
        case .title, .you: .accent
        case .upset, .bubble: .warn
        case .streak: .pos
        case .rout, .slump: .neg
        case .escape, .thriller: .neutral
        }
    }
}
