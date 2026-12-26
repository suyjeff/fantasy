import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// One trade priced: what it does for you and for them, and whether they would take it.
struct TradeTray: View {
    let key: String
    let league: League
    /// Goes up once its effect on the playoffs is in, to ask again.
    @State private var played = 0

    var body: some View {
        if let me = league.settings?.team?.id, let deal = TradeArg(key: key)?.deal(from: me) {
            Asked(league, about: .trade(key), again: played) {
                try await league.ask(.deal, PriceArg(deal))
            } content: { slice in
                TrayPage(slice.word.isEmpty ? "Trade" : slice.word, shows: .trade(TradeArg(slice.deal, from: me)?.key ?? "")) { TradePage(slice: slice) }
            }
            .task(id: league.round) {
                // The trade stands without it.
                do { for try await _ in try await league.run(.leverage(DealsArg([deal]))) { played += 1 } } catch {}
            }
        } else {
            EmptyState(Route.trade(key).gone, icon: .warning)
        }
    }
}

private struct TradePage: View {
    let slice: DealSlice

    var body: some View {
        let mine = slice.sides.first { $0.team.mine }, theirs = slice.sides.first { !$0.team.mine }
        Panel {
            StatGrid(stats(mine))
            if let caution = slice.caution { Text(caution).textRole(.rowDetail).fixedSize(horizontal: false, vertical: true) }
            if !slice.valid { Text("Somebody in it has moved").textRole(.rowDetail).toned(.warn) }
        }
        if let mine {
            players("You Get", mine.gets)
            players("You Send", mine.sends)
            if !mine.cuts.isEmpty { Panel("To Make Room") { Text("You'd drop \(TradeWords.names(mine.cuts))").textRole(.rowDetail) } }
            if !mine.problems.isEmpty { Panel("Problems") { Reasons(mine.problems.map { Reason($0, .warn) }) } }
            let weeks = mine.weeks.compactMap { week in week.delta.n.map { WeekValue(week: week.week, value: $0) } }
            if weeks.count > 1 { Panel("Your Lineup by Week") { WeekBars("Change to your lineup by week", weeks, signed: true) } }
        }
        if let theirs {
            Panel(theirs.team.name) {
                Opens(.team(theirs.team.id), said: Spoken.sentence([theirs.team.name, "\(Spoken.figure(theirs.net.text)) points a week for them"])) {
                    HStack(spacing: 10) {
                        Crest(team: theirs.team, size: 36)
                        Text(theirs.team.owner).textRole(.rowName)
                        Spacer(minLength: 8)
                        Text(theirs.net.text).textRole(.rowFigure).lineLimit(1)
                        Text("pts/wk").detailed()
                    }
                }
                if !theirs.reasons.isEmpty { Reasons(theirs.reasons.map { Reason($0) }) }
            }
        }
    }

    private func stats(_ mine: DealSideRow?) -> [StatItem] {
        var out = [StatItem("For you", slice.net.text, unit: "pts/wk", note: mine.map { .plain($0.better) })]
        if let odds = slice.odds { out.append(StatItem("Would they?", odds.label, share: odds.meter)) }
        if let yours = slice.yours { out.append(StatItem("With your reads", yours.text, unit: "pts/wk", tone: .accent)) }
        if let playoffs = slice.leverage {
            out.append(StatItem("Your playoff odds", playoffs.mine.text, note: playoffs.mineTitle.isNone ? nil : .plain("title \(playoffs.mineTitle.text)")))
        }
        return out
    }

    @ViewBuilder private func players(_ title: String, _ players: [DealPlayer]) -> some View {
        if !players.isEmpty {
            Panel(title) {
                Lines(players) { one in
                    PlayerLine(
                        one.player, detail: one.player.nfl, note: one.note.map { [$0.label, $0.text].compactMap { $0 }.joined(separator: ": ") },
                        said: ["\(one.perWeek.text) points a week", one.note?.text]
                    ) {
                        ScoreText(one.perWeek.text, .projected)
                        Text("pts/wk").detailed()
                    }
                }
            }
        }
    }
}
