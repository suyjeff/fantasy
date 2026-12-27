import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Every champion the league has had, newest first, and how each seed has done in the title game.
struct ChampionsTray: View {
    let league: League

    var body: some View {
        Asked(league, about: .champions) {
            let slice = try await league.champions()
            return slice.titles.isEmpty ? nil : slice
        } content: { (slice: ChampionsSlice) in
            TrayPage("Champions", shows: .champions) { ChampionsPage(slice: slice) }
        }
    }
}

private struct ChampionsPage: View {
    let slice: ChampionsSlice

    var body: some View {
        Panel {
            Lines(slice.titles) { title in
                if let team = title.champion.team {
                    Opens(.team(team.id), said: spoken(title)) { line(title) }
                } else {
                    line(title).accessibilityElement(children: .ignore).accessibilityLabel(spoken(title)).accessibilityAddTraits(.isStaticText)
                }
            }
        }
        if slice.titles.count > 1, !slice.seeds.isEmpty {
            Panel("Title Games by Seed") {
                ForEach(slice.seeds, id: \.seed) { LabeledContent("#\($0.seed) seed", value: ChampionWords.record($0)) }
            }
            .labeledContentStyle(.figure)
        }
    }

    private func line(_ title: ChampionsSlice.Title) -> some View {
        ListRow(title.champion.name) {
            Avatar((title.champion.team?.avatar ?? title.champion.avatar).flatMap { URL(string: $0) }, name: title.champion.name, size: 36)
        } detail: {
            Beside(alignment: .firstTextBaseline, spacing: 6) {
                if title.champion.team?.mine == true { Tag("You", tone: .accent) }
                RowNote(ChampionWords.detail(title))
            }
        } figures: {
            RowFigures(title.season, under: ChampionWords.score(title))
        }
    }

    private func spoken(_ title: ChampionsSlice.Title) -> String {
        Spoken.sentence([title.season, title.champion.name, ChampionWords.detail(title).replacingOccurrences(of: " · ", with: ", "), ChampionWords.score(title)?.replacingOccurrences(of: "–", with: " to ")])
    }
}
