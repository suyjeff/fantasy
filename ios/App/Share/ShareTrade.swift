import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// A trade between two teams, to send.
struct ShareTray: View {
    let key: String
    let league: League

    var body: some View {
        if let me = league.settings?.team?.id, let trade = TradeArg(key: key) {
            ShareTrade(deal: trade.deal(from: me), about: .share(key), league: league)
        } else {
            EmptyState(Route.share(key).gone, icon: .warning)
        }
    }
}

/// A trade as a link with a few words. For one team it says only what the deal does for them, and for the league what it does
/// for everyone (src/engine/tradeShare.ts).
struct ShareTrade: View {
    enum Reader: Hashable {
        case league, team(TeamID)
    }

    let deal: DealArg
    let about: Route
    let league: League
    /// Nil until another is picked: the first team it is with.
    @State private var picked: Reader?
    @State private var signs = true
    @State private var note = ""
    @State private var played = 0
    /// As the web's note is (`NOTE_MAX`).
    private static let longest = 90

    var body: some View {
        let to = reader
        Asked(league, about: about, again: [AnyHashable(to), AnyHashable(signs), AnyHashable(note), AnyHashable(played)]) {
            try await league.ask(.shareTrade, ShareTradeArg(deal, to: team(to), sign: signs, note: note))
        } content: { slice in
            TrayPage("Share Trade", shows: about) { page(slice) }
        }
        .task(id: league.round) {
            // It stands without what it does to their playoffs.
            do { for try await _ in try await league.run(.leverage(DealsArg([deal]))) { played += 1 } } catch {}
        }
    }

    private var reader: Reader {
        if let picked { return picked }
        let mine = league.settings?.team?.id
        return deal.teams.first { $0 != mine }.map { .team($0) } ?? .league
    }
    private func team(_ reader: Reader) -> TeamID? { if case .team(let id) = reader { id } else { nil } }

    @ViewBuilder private func page(_ slice: ShareTradeSlice) -> some View {
        Sent(slice: slice)
        Panel {
            VStack(alignment: .leading, spacing: 8) {
                Beside {
                    Text("For").textRole(.name).accessibilityHidden(true)
                    Spacer(minLength: 0)
                    OptionMenu("For", selection: Binding { reader } set: { picked = $0 }, options: options(slice), look: .words)
                }
                .frame(minHeight: 44)
                Toggle("Include Your Team Name", isOn: $signs).textRole(.name).frame(minHeight: 44)
                TextField("Add a note", text: $note)
                    .textRole(.name)
                    .submitLabel(.done)
                    .frame(minHeight: 28)
                    .boxed()
                    .onChange(of: note) { _, new in if new.count > Self.longest { note = String(new.prefix(Self.longest)) } }
            }
        }
        PageHead {
            let message = TradeWords.message(slice)
            if let link = slice.link.flatMap({ URL(string: $0) }) {
                ShareLink(item: link, message: Text(message)) { Text("Share Link") }.contentAction(main: true, wide: true)
            } else {
                ShareLink(item: message) { Text("Share Text") }.contentAction(main: true, wide: true)
            }
            Text(slice.link == nil ? "This trade is too big for a link, so only the words are sent." : "The link opens this trade in the builder on the web.")
                .detailed().multilineTextAlignment(.center).frame(maxWidth: .infinity)
        }
    }

    private func options(_ slice: ShareTradeSlice) -> [OptionMenu<Reader>.Option] {
        slice.partners.map { .init(.team($0.id), $0.name, detail: "Shows their gains only") } + [.init(.league, "The League", detail: "Shows every team’s gains")]
    }
}

/// What is sent, as it stands: your note, who gets whom, and what comes of it.
private struct Sent: View {
    let slice: ShareTradeSlice

    var body: some View {
        Panel(slice.to.map { "Trade Idea for \($0.name)" } ?? "Trade Idea") {
            VStack(alignment: .leading, spacing: 10) {
                if let from = slice.from { Text("From \(from)").detailed() }
                if let note = slice.note { Text("“\(note)”").textRole(.prose).fixedSize(horizontal: false, vertical: true) }
                if slice.sides.count == 2 {
                    TradePair(first: half(slice.sides[0]), second: half(slice.sides[1]))
                } else {
                    ForEach(Array(slice.sides.enumerated()), id: \.offset) { _, side in
                        VStack(alignment: .leading, spacing: 4) {
                            Text(side.head).textRole(.detail, weight: .semibold)
                            ForEach(side.players, id: \.player.id) { one in
                                ListRow(one.player.name, detail: [one.player.pos, one.from.map { "from \($0)" }].compactMap { $0 }.joined(separator: ", ")) {
                                    Face(player: one.player, size: 34)
                                } figures: {
                                    if !one.perWeek.isNone { RowFigures(one.perWeek.text, unit: "pts/wk") }
                                }
                            }
                            if side.faab > 0 { Text("$\(side.faab) FAAB").textRole(.compact) }
                            if side.players.isEmpty, side.faab == 0 { Text("Nothing").detailed() }
                        }
                        .boxed()
                    }
                }
                if !slice.stats.isEmpty {
                    VStack(spacing: 0) {
                        ForEach(slice.stats, id: \.label) { FigureRow($0.label, $0.unit == "%" ? $0.value + "%" : $0.value, unit: $0.unit == "%" ? nil : $0.unit, tone: $0.tone.drawn) }
                    }
                }
            }
        }
        .said(TradeWords.message(slice).replacing("\n", with: ". "))
        .accessibilityIdentifier("card")
    }

    private func half(_ side: ShareTradeSlice.Side) -> TradePair.Half {
        .init(side.head, side.players.map { .init(player: $0.player, figure: $0.perWeek.isNone ? nil : $0.perWeek.text) }, money: side.faab > 0 ? "$\(side.faab)" : nil)
    }
}
