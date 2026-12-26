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
                Lines(slice.seeds) { seed in
                    Beside {
                        Text("#\(seed.seed) seed").textRole(.rowName).frame(maxWidth: .infinity, alignment: .leading)
                        Text(ChampionWords.record(seed)).detailed()
                    }
                    .accessibilityElement(children: .combine)
                }
            }
        }
    }

    private func line(_ title: ChampionsSlice.Title) -> some View {
        Beside {
            HStack(spacing: 10) {
                Avatar((title.champion.team?.avatar ?? title.champion.avatar).flatMap { URL(string: $0) }, name: title.champion.name, size: 40)
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 6) {
                        Text(title.champion.name).textRole(.rowName)
                        if title.champion.team?.mine == true { Tag("You", tone: .accent) }
                    }
                    Text(Wrap.facts(ChampionWords.detail(title))).detailed()
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            VStack(alignment: .trailing, spacing: 2) {
                Text(title.season).textRole(.rowFigure)
                if let score = ChampionWords.score(title) { Text(score).textRole(.detailFigure).foregroundStyle(Color.ink(.detail)) }
            }
            .fixedSize()
        }
    }

    private func spoken(_ title: ChampionsSlice.Title) -> String {
        Spoken.sentence([title.season, title.champion.name, ChampionWords.detail(title).replacingOccurrences(of: " · ", with: ", "), ChampionWords.score(title)?.replacingOccurrences(of: "–", with: " to ")])
    }
}
