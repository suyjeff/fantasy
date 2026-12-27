import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Up to four trades side by side: a sentence on which is best at what, who is in each, and the measures, the best filled.
struct CompareTray: View {
    let league: League
    @Environment(AppModel.self) private var app
    /// Goes up as each one's effect on the playoffs comes in.
    @State private var played = 0

    var body: some View {
        let deals = app.compared
        let terms = deals.map(\.terms)
        Asked(league, about: .compare, again: [AnyHashable(terms), AnyHashable(played)]) {
            if deals.isEmpty { return nil }
            return try await league.ask(.compare, DealsArg(deals))
        } content: { (slice: CompareSlice) in
            TrayPage("Compare Trades", shows: .compare) { ComparePage(slice: slice) }
        }
        .task(id: [AnyHashable(league.round), AnyHashable(terms)]) {
            // They stand without it.
            do { for try await _ in try await league.run(.leverage(DealsArg(deals))) { played += 1 } } catch {}
        }
    }
}

/// Puts a trade with the ones to compare, or takes it out.
struct CompareButton: View {
    let deal: DealArg
    @Environment(AppModel.self) private var app

    var body: some View {
        let isIn = app.isCompared(deal)
        let isFull = !isIn && app.compared.count >= CompareWords.most
        let title = isIn ? "Added to Compare" : isFull ? "\(CompareWords.most) Trades Max" : "Compare"
        Button { app.compare(deal) } label: {
            ViewThatFits(in: .horizontal) {
                Label(title, icon: isIn ? .check : .compare).lineLimit(1)
                Label(isIn ? "Added" : title, icon: isIn ? .check : .compare)
            }
        }
        .contentAction()
        .layoutPriority(1)
        .accessibilityLabel(title)
        .accessibilityAddTraits(isIn ? .isSelected : [])
        .disabled(isFull)
        .accessibilityIdentifier("compare this")
        .sensoryFeedback(.toggle, trigger: isIn)
    }
}

private struct ComparePage: View {
    let slice: CompareSlice
    @Environment(AppModel.self) private var app
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        if !slice.verdict.isEmpty { Banner(slice.verdict, icon: .league).onPage() }
        ForEach(slice.columns.filter(\.out), id: \.letter) { column in
            Banner("Trade \(column.letter): a player changed teams or the FAAB is spent. Edit or remove this trade.", icon: .alert, urgent: true).onPage()
        }
        switch slice.columns.count {
        case 0: EmptyView()
        case 1: Panel { TradeHalf(column: slice.columns[0]) { open(slice.columns[0].deal) } }
        case 2:
            Pair(.small, mark: PairMark.none) { place in
                let column = slice.columns[place == .first ? 0 : 1]
                TradeHalf(column: column) { open(column.deal) }
            }
            .onPage()
            Panel { measures }
        default:
            Panel {
                tiles.padding(.bottom, 14)
                measures
            }
        }
        ForEach(slice.columns.filter { !$0.flags.isEmpty }, id: \.letter) { column in
            Panel("Trade \(column.letter)") { Reasons(column.flags.map { Reason($0.text.prefix(1).uppercased() + $0.text.dropFirst(), $0.tone.drawn, claim: $0.label) }) }
        }
        PageHead {
            Menu {
                ForEach(slice.columns, id: \.letter) { column in
                    Button(role: .destructive) { app.compare(column.deal) } label: { Text("Trade \(column.letter), \(column.with)") }
                }
            } label: {
                MenuChip("Remove a Trade")
            }
        }
    }

    // ---------- The measures ----------

    private var measures: some View {
        VStack(spacing: slice.columns.count > 2 ? 12 : 4) {
            Comparison(CompareWords.rows(slice).map { ComparisonRow($0.title, $0.figures, best: $0.best) }, names: slice.columns.map { "Trade \($0.letter)" })
            if slice.columns.contains(where: { $0.odds != nil }) {
                accept
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(Spoken.sentence(["They accept"] + slice.columns.map { "Trade \($0.letter) \($0.odds?.label ?? "not known")" }))
            }
        }
    }

    /// As the figures above it stand, but a word: a pill where there is room for one, and otherwise its icon over it.
    @ViewBuilder private var accept: some View {
        let label = Text("They accept").textRole(.detail).foregroundStyle(Ink.detail)
        if slice.columns.count == 2, !size.isAccessibilitySize {
            HStack(spacing: 8) {
                pill(slice.columns[0].odds).frame(maxWidth: .infinity, alignment: .leading)
                label.lineLimit(1).fixedSize()
                pill(slice.columns[1].odds).frame(maxWidth: .infinity, alignment: .trailing)
            }
            .frame(minHeight: 40)
        } else {
            VStack(spacing: 4) {
                label
                HStack(alignment: .top, spacing: Card.seam) {
                    ForEach(slice.columns, id: \.letter) { column in
                        VStack(spacing: 2) {
                            if let odds = column.odds {
                                IconImage(odds.tone == .pos ? .helps : odds.tone == .neg ? .hurts : .unsure, size: 20)
                                Text(odds.label).textRole(.unit).lineLimit(2).minimumScaleFactor(0.8).multilineTextAlignment(.center)
                            } else {
                                Text("–")
                            }
                        }
                        .toned(tone(column.odds))
                        .frame(maxWidth: .infinity)
                    }
                }
            }
        }
    }
    @ViewBuilder private func pill(_ odds: OddsRead?) -> some View {
        if let odds { Pill(odds.label, tone: tone(odds)) } else { Text("–").foregroundStyle(Ink.detail) }
    }
    /// Neither likely nor not is a doubt, as an odds pill has it.
    private func tone(_ odds: OddsRead?) -> Tone { odds.map { $0.tone == .neutral ? .warn : $0.tone.drawn } ?? .neutral }

    // ---------- Three or four ----------

    /// Each over its column of figures.
    private var tiles: some View {
        let stacked = size.isAccessibilitySize
        let layout = stacked ? AnyLayout(VStackLayout(spacing: Card.seam)) : AnyLayout(HStackLayout(spacing: Card.seam))
        return layout {
            ForEach(Array(slice.columns.enumerated()), id: \.element.letter) { index, column in
                Button { open(column.deal) } label: {
                    let inside = stacked ? AnyLayout(HStackLayout(spacing: 12)) : AnyLayout(VStackLayout(spacing: 6))
                    inside {
                        LetterBadge(letter: column.letter, best: column.best.contains(.lineup))
                        if !stacked { Overlapped(Array(column.gets.prefix(2))) { Face(player: $0, size: 26, marked: false) } }
                        Text(column.with).textRole(.unit).lineLimit(2).multilineTextAlignment(stacked ? .leading : .center)
                    }
                    .padding(.horizontal, stacked ? 14 : 5)
                    .padding(.vertical, 12)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: stacked ? .leading : .top)
                    .cell(first: stacked || index == 0, last: stacked || index == slice.columns.count - 1)
                }
                .buttonStyle(.tile)
                .accessibilityLabel(column.spoken)
            }
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    /// Its tray, or the builder for one with money or a third team in it.
    private func open(_ deal: DealArg) {
        if let me = app.me?.id, let trade = TradeArg(deal, from: me) { app.trail.open(.trade(trade.key)) } else { app.build(deal) }
    }
}

/// One of two trades: whom it is with, and who comes and goes, from its half's outer edge.
private struct TradeHalf: View {
    let column: CompareSlice.Column
    let open: () -> Void
    @Environment(AppModel.self) private var app
    @Environment(\.trails) private var trails

    var body: some View {
        Button(action: open) {
            VStack(alignment: trails ? .trailing : .leading, spacing: 12) {
                Outward {
                    LetterBadge(letter: column.letter, best: column.best.contains(.lineup))
                    Text(column.with).textRole(.compact, weight: .semibold).lineLimit(2).minimumScaleFactor(0.85)
                }
                players("You send", column.sends, money: money { $0.from })
                players("You get", column.gets, money: money { $0.to })
            }
            .multilineTextAlignment(trails ? .trailing : .leading)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: trails ? .topTrailing : .topLeading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.tile)
        .accessibilityLabel(column.spoken)
    }

    private func money(_ end: (DealArg.Payment) -> TeamID) -> Int { column.deal.faab.filter { end($0) == app.me?.id }.reduce(0) { $0 + $1.dollars } }

    @ViewBuilder private func players(_ title: String, _ players: [PlayerRef], money: Int) -> some View {
        if !players.isEmpty || money > 0 {
            VStack(alignment: trails ? .trailing : .leading, spacing: 7) {
                Text(title).textRole(.detail, weight: .semibold)
                ForEach(players) { player in
                    Outward {
                        Face(player: player, size: 30)
                        Text(player.unit ? TeamColor.name(player.nfl ?? player.short) : player.short).textRole(.compact).lineLimit(1).minimumScaleFactor(0.7).fixedSize(horizontal: false, vertical: true)
                    }
                }
                if money > 0 { Text("$\(money) FAAB").textRole(.compact) }
            }
        }
    }
}

extension CompareSlice.Column {
    fileprivate var with: String { TradeWords.list(partners.map(\.name)) }
    /// "Open trade A with Fourth & Long, send Cam Skattebo, get Saquon Barkley".
    fileprivate var spoken: String {
        Spoken.sentence(["Open trade \(letter) with \(with)", said("send", sends), said("get", gets)])
    }
    private func said(_ verb: String, _ players: [PlayerRef]) -> String? { players.isEmpty ? nil : "\(verb) \(TradeWords.list(players.map(\.name)))" }
}
