import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Two to four players for one place in your lineup: who to start, by how much, and what would change it.
struct StartSitTray: View {
    let ids: [PlayerID]
    let league: League

    var body: some View {
        Asked(league, about: .startSit(ids)) {
            try await league.ask(.startSit, StartSitArg(players: ids))
        } content: { slice in
            TrayPage(slice.headline.isEmpty ? "Start or Sit" : slice.headline, shows: .startSit(slice.options.compactMap(\.players.first?.id))) { StartSitPage(slice: slice) }
        }
    }
}

private struct StartSitPage: View {
    let slice: StartSitSlice

    var body: some View {
        Panel {
            if let problem = slice.problem { Text(problem).detailed() }
            Lines(slice.options) { option($0) }
        }
        StartSitCase(slice: slice)
    }

    @ViewBuilder private func option(_ option: StartSitOption) -> some View {
        if let player = option.players.first {
            let facts = slice.players.first { $0.player.id == player.id }
            let picked = option.key == slice.pick
            VStack(alignment: .leading, spacing: 6) {
                PlayerLine(
                    player, detail: facts.map { [$0.game, $0.day].compactMap { $0 }.joined(separator: " · ") },
                    said: [picked ? "the pick" : nil, "projected \(option.exp.text)", option.top.isNone ? nil : "\(Spoken.figure(option.top.text)) to score the most", facts.map { WeekWords.spoken(game: $0.game) }]
                ) {
                    ScoreText(option.exp.text, .projected)
                    if picked { Tag("Start", tone: .pos) }
                }
                if let top = option.top.n {
                    HStack(spacing: 10) {
                        Meter(top, of: 1, tone: picked ? .accent : .neutral)
                        Text("\(option.top.text) to score more").detailed().lineLimit(1).fixedSize()
                    }
                    .accessibilityHidden(true)
                }
            }
        }
    }
}

/// By how much, why, and what would change it: the same for one player against another as for a pair.
struct StartSitCase: View {
    let slice: StartSitSlice
    @State private var column = "ceiling"

    var body: some View {
        if !stats.isEmpty || slice.why != nil || slice.tip != nil {
            Panel {
                if !stats.isEmpty { StatGrid(stats) }
                if let why = slice.why { Text(why).textRole(.rowDetail).fixedSize(horizontal: false, vertical: true) }
                if let tip = slice.tip { Callout(.insight, tip) }
            }
        }
        if !slice.reasons.isEmpty { Panel("Why") { Reasons(slice.reasons.map { Reason($0) }) } }
        Panel("Range") {
            FigureTable(ranked.map(Ranged.init), columns: Ranged.columns, chosen: $column, name: { $0.player.player.short })
        }
        let matchups = ranked.compactMap { player in player.matchup.map { Reason($0.text, $0.tone.drawn, claim: "\(player.player.short) \(player.game)") } }
        if !matchups.isEmpty { Panel("Matchups") { Reasons(matchups) } }
        if !slice.scenarios.isEmpty {
            Panel("What Would Change It") {
                Lines(slice.scenarios) { Text($0.text).textRole(.rowDetail).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading) }
            }
        }
    }

    /// In the order they are weighed in above, the pick first, not the order they were asked in.
    private var ranked: [StartSitPlayer] {
        let order = slice.options.flatMap { $0.players.map(\.id) }
        return order.compactMap { id in slice.players.first { $0.player.id == id } }
    }

    private var stats: [StatItem] {
        var out: [StatItem] = []
        if !slice.points.isNone { out.append(StatItem("Edge", slice.points.text, unit: "pts")) }
        if !slice.odds.isNone { out.append(StatItem("Your win odds", slice.odds.text)) }
        return out
    }
}

private struct Ranged: Identifiable {
    let player: StartSitPlayer
    var id: PlayerID { player.player.id }

    static var columns: [FigureColumn<Ranged>] {
        [
            FigureColumn("ceiling", "Ceiling") { $0.player.ceiling.text },
            FigureColumn("floor", "Floor") { $0.player.floor.text },
            FigureColumn("boom", "Boom") { $0.player.boom.text },
            FigureColumn("bust", "Bust") { $0.player.bust.text },
            FigureColumn("play", "To play") { $0.player.play.text },
        ]
    }
}
