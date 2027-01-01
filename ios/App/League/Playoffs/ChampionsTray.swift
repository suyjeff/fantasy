import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Every champion the league has had: the latest on gold, the rest under it, and how each seed has done in the title game.
struct ChampionsTray: View {
    let league: League
    /// Asked for again, for the seasons that didn't load.
    @State private var tries = 0

    var body: some View {
        Asked(league, about: .champions, after: tries) {
            let slice = try await league.champions()
            return slice.titles.isEmpty && slice.missed == nil ? nil : slice
        } content: { (slice: ChampionsSlice) in
            TrayPage("Past Champions", shows: .champions) {
                ChampionsPage(slice: slice)
                if let missed = slice.missed {
                    Panel {
                        Reasons([Reason(missed, .warn)])
                        Button("Try Again") { tries += 1 }.contentAction(wide: true).padding(.top, 14)
                    }
                }
            }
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
                Lines(rest, spacing: 14) { title in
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
        return ChampionCard(team: team, title: "\(title.season) Champion", line: ChampionWords.beat(title), final: final(title))
    }

    private func final(_ title: ChampionsSlice.Title) -> ChampionCard.Final? {
        guard let loser = title.runnerUp, let score = ChampionWords.score(title) else { return nil }
        return .init(score: score, loser: crest(loser, size: 32))
    }

    /// The year, then its final as a game: whoever won over whoever they beat, each with their score.
    private func line(_ title: ChampionsSlice.Title) -> some View {
        let score = ChampionWords.score(title)
        return VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 12) {
                Text(title.season).textRole(.label)
                Spacer(minLength: 0)
                if let detail = ChampionWords.detail(title) { Text(detail).detailed() }
            }
            FinishedSide(crest: crest(title.champion, size: 24), name: title.champion.name, score: score?.won, won: true)
            if let loser = title.runnerUp { FinishedSide(crest: crest(loser, size: 24), name: loser.name, score: score?.lost, won: false) }
        }
        .padding(.bottom, 8)
    }

    private func crest(_ side: ChampionsSlice.Finalist, size: CGFloat) -> CrestPicture {
        CrestPicture((side.team?.avatar ?? side.avatar).flatMap { URL(string: $0) }, name: side.name, id: side.team?.id.rawValue ?? side.name, size: size)
    }

    private func spoken(_ title: ChampionsSlice.Title) -> String {
        Spoken.sentence([title.season, title.champion.name, ChampionWords.detail(title), ChampionWords.beat(title), ChampionWords.score(title)?.spoken])
    }
}
