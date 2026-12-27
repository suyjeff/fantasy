import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Every champion the league has had: the latest on gold, the rest under it, and how each seed has done in the title game.
struct ChampionsTray: View {
    let league: League

    var body: some View {
        Asked(league, about: .champions) {
            let slice = try await league.champions()
            return slice.titles.isEmpty ? nil : slice
        } content: { (slice: ChampionsSlice) in
            TrayPage("Past Champions", shows: .champions) { ChampionsPage(slice: slice) }
        }
    }
}

private struct ChampionsPage: View {
    let slice: ChampionsSlice

    var body: some View {
        let latest = slice.titles.first.flatMap(card)
        latest
        let rest = Array(slice.titles.dropFirst(latest == nil ? 0 : 1))
        if !rest.isEmpty {
            Panel(latest == nil ? nil : "Earlier Champions") {
                Lines(rest) { title in
                    if let team = title.champion.team {
                        Opens(.team(team.id), said: spoken(title)) { line(title) }
                    } else {
                        line(title).said(spoken(title))
                    }
                }
            }
        }
        if slice.titles.count > 1, !slice.seeds.isEmpty {
            Panel("Titles by Seed") {
                Lines(slice.seeds) { seed in
                    let (lost, unit) = (ChampionWords.lost(seed), seed.won == 1 ? "title" : "titles")
                    ListRow("\(Figures.place(seed.seed)) seed", detail: lost) {} figures: { RowFigures("\(seed.won)") }
                        .said(Spoken.sentence(["\(Figures.place(seed.seed)) seed", "\(seed.won) \(unit)", lost]))
                }
            }
        }
    }

    /// By the name they won under, or nil when they have left the league: the card opens their team.
    private func card(_ title: ChampionsSlice.Title) -> ChampionCard? {
        guard var team = title.champion.team else { return nil }
        team.name = title.champion.name
        return ChampionCard(team: team, title: "\(title.season) Champion", line: ChampionWords.beat(title), score: ChampionWords.score(title))
    }

    private func line(_ title: ChampionsSlice.Title) -> some View {
        ListRow(title.champion.name, detail: ChampionWords.detail(title), mine: title.champion.team?.mine == true) {
            CrestPicture(
                (title.champion.team?.avatar ?? title.champion.avatar).flatMap { URL(string: $0) }, name: title.champion.name, id: title.champion.team?.id.rawValue ?? title.champion.name)
        } figures: {
            RowFigures(title.season, under: ChampionWords.score(title))
        }
    }

    private func spoken(_ title: ChampionsSlice.Title) -> String {
        Spoken.sentence([title.season, title.champion.name, ChampionWords.detail(title), ChampionWords.score(title)?.replacingOccurrences(of: "–", with: " to ")])
    }
}
