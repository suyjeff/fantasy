import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// One trade priced: what it does for you and for them, and whether they would accept it.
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
                TrayPage(title(slice), shows: .trade(TradeArg(slice.deal, from: me)?.key ?? "")) { TradePage(slice: slice, league: league) }
            }
            .task(id: league.round) {
                // The trade stands without it.
                do { for try await _ in try await league.run(.leverage(DealsArg([deal]))) { played += 1 } } catch {}
            }
        } else {
            EmptyState(Route.trade(key).gone, icon: .warning)
        }
    }

    private func title(_ slice: DealSlice) -> String {
        slice.sides.first { !$0.team.mine }.map { "Trade with \($0.team.name)" } ?? "Trade"
    }
}

private struct TradePage: View {
    let slice: DealSlice
    let league: League
    @Environment(AppModel.self) private var app

    var body: some View {
        let mine = slice.sides.first { $0.team.mine }, theirs = slice.sides.first { !$0.team.mine }
        if !slice.valid, !slice.unpriced { Banner("A player in this trade changed teams.", icon: .alert, urgent: true).onPage() }
        if slice.active, slice.valid || slice.unpriced { Banner(TradeWords.outcome(slice), icon: slice.sign, stat: slice.net.isNone ? nil : slice.net.text, unit: "pts/wk").onPage() }
        if let mine { TradePair(first: .init("You send", mine.sends), second: .init("You get", mine.gets), opens: true, isOpen: true).onPage() }
        ActionRow {
            Button { app.build(slice.deal) } label: { Label("Edit", icon: .edit).fixedSize() }.contentAction(main: true, wide: true)
            CompareButton(deal: slice.deal)
            if let me = app.me?.id, let trade = TradeArg(slice.deal, from: me) {
                Button { app.trail.open(.share(trade.key)) } label: { IconImage(.share, size: 24) }.roundAction("Share").accessibilityIdentifier("share this")
            }
        }
        .flatActions()
        if !app.compared.isEmpty { Onward(CompareWords.open(app.compared.count), to: .compare) }
        if let mine, !mine.problems.isEmpty { Panel("Problems") { Reasons(mine.problems.map { Reason($0, .warn) }) } }
        WhatChanges(slice: slice)
        if let theirs { TheirOdds(side: theirs) }
        GradePanel(slice: slice, league: league)
        if let mine {
            let weeks = mine.weeks.compactMap { week in week.delta.n.map { WeekValue(week: week.week, value: $0) } }
            if weeks.count > 1 { Panel("Lineup Gain by Week") { WeekBars("Lineup gain by week", weeks, signed: true) } }
            Drops(title: "You Drop", players: mine.cuts)
        }
        if let theirs { Drops(title: "They Drop", players: theirs.cuts) }
        outlook((mine?.gets ?? []) + (mine?.sends ?? []))
    }

    /// Whoever in it has an injury, a role or a price worth knowing about.
    @ViewBuilder private func outlook(_ players: [DealPlayer]) -> some View {
        let noted = players.filter { $0.note != nil }
        if !noted.isEmpty {
            Panel("Player Outlook") {
                Lines(noted) { one in
                    PlayerLine(one.player, detail: one.note?.label ?? one.player.pos, note: one.note?.text, said: [one.note?.label, one.note?.text]) {}
                }
            }
        }
    }
}

extension DealSlice {
    /// Whether it helps you, as an icon beside the words that say so.
    var sign: Icon {
        switch net.n {
        case nil: .info
        case let net? where net >= 0.25: .helps
        case let net? where net <= -0.25: .hurts
        default: .even
        }
    }
}
