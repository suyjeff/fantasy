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
        .feels(.toggle, isIn)
    }
}

private struct ComparePage: View {
    let slice: CompareSlice
    @Environment(AppModel.self) private var app
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        if !slice.verdict.isEmpty, slice.columns.contains(where: { !$0.out }) {
            let verdict = CompareWords.verdict(slice)
            Banner(verdict.text, icon: .trades, stat: verdict.perWeek, unit: "pts/wk").onPage()
        }
        ForEach(slice.columns.filter(\.out), id: \.letter) { column in
            Banner("Trade \(column.letter) is out of date. Edit or remove it.", icon: .alert, urgent: true).onPage()
        }
        switch slice.columns.count {
        case 0: EmptyView()
        case 1:
            Panel { Button { open(slice.columns[0].deal) } label: { TradeHalf(column: slice.columns[0]) }.buttonStyle(.tile).accessibilityLabel(slice.columns[0].spoken) }
        case 2:
            let (a, b) = (slice.columns[0], slice.columns[1])
            Panel(inset: 8) {
                Pair(.full, mine: a.best.contains(.lineup) ? .first : b.best.contains(.lineup) ? .second : nil, mark: .none) { place in
                    let column = place == .first ? a : b
                    Button { open(column.deal) } label: { TradeHalf(column: column) }.buttonStyle(.tile).accessibilityLabel(column.spoken)
                }
                VStack(spacing: 14) {
                    players("You get", a.gets, b.gets) { $0.to }
                    SoftLine()
                    players("You send", a.sends, b.sends) { $0.from }
                }
                .padding(.horizontal, 14)
                .padding(.top, 16)
                .padding(.bottom, 10)
            }
            Panel("Trade Impact") { measures }
        default:
            Panel {
                heads.padding(.bottom, 8)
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

    /// Who comes, or goes, in each of two: the same line of the page for both.
    private func players(_ title: String, _ a: [PlayerRef], _ b: [PlayerRef], money end: @escaping (DealArg.Payment) -> TeamID) -> some View {
        VStack(spacing: 6) {
            Text(title).textRole(.label)
            HStack(alignment: .top, spacing: 16) {
                column(a, money(slice.columns[0], end), trails: false)
                column(b, money(slice.columns[1], end), trails: true)
            }
        }
        .said(Spoken.sentence([title] + zip(slice.columns, [a, b]).map { side, players in
            "Trade \(side.letter), \(TradeWords.list(players.map(\.name) + (money(side, end) > 0 ? ["\(money(side, end)) dollars"] : [])))"
        }))
    }
    private func column(_ players: [PlayerRef], _ money: Int, trails: Bool) -> some View {
        VStack(alignment: trails ? .trailing : .leading, spacing: 0) {
            ForEach(players) { Spot(player: $0, trails: trails) }
            if money > 0 { Text("$\(money) FAAB").textRole(.detail).frame(minHeight: 36) }
        }
        .frame(maxWidth: .infinity, alignment: trails ? .topTrailing : .topLeading)
    }
    private func money(_ column: CompareSlice.Column, _ end: (DealArg.Payment) -> TeamID) -> Int {
        column.deal.faab.filter { end($0) == app.me?.id }.reduce(0) { $0 + $1.dollars }
    }

    // ---------- The measures ----------

    private var measures: some View {
        VStack(spacing: slice.columns.count == 2 ? 5 : 0) {
            // Two have their points in the halves over this.
            Comparison(CompareWords.rows(slice).dropFirst(slice.columns.count == 2 ? 1 : 0).map { ComparisonRow($0.title, $0.figures, best: $0.best) }, names: slice.columns.map { "Trade \($0.letter)" })
            if slice.columns.contains(where: { $0.odds != nil }) {
                accept
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(Spoken.sentence(["Acceptance odds"] + slice.columns.map { "Trade \($0.letter) \($0.odds?.label ?? "not known")" }))
            }
        }
    }

    /// As the figures above it stand, but a word, on its own colour or under its icon.
    @ViewBuilder private var accept: some View {
        if slice.columns.count == 2, !size.isAccessibilitySize {
            Facing("Acceptance", won: { slice.columns[$0].odds == nil ? nil : tone(slice.columns[$0].odds) }) { side in
                Text(slice.columns[side].odds?.label ?? "–").textRole(.label).toned(tone(slice.columns[side].odds)).lineLimit(1).minimumScaleFactor(0.8)
            }
        } else {
            MeasureRow("Acceptance") {
                ForEach(slice.columns, id: \.letter) { column in
                    VStack(spacing: 2) {
                        if let odds = column.odds {
                            IconImage(odds.tone == .pos ? .helps : odds.tone == .neg ? .hurts : .unsure, size: 20)
                            Text(odds.label).textRole(.label).lineLimit(2).minimumScaleFactor(0.8).multilineTextAlignment(.center)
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
    /// Neither likely nor not is a doubt, as an odds pill has it.
    private func tone(_ odds: OddsRead?) -> Tone { odds.map { $0.tone == .neutral ? .warn : $0.tone.drawn } ?? .neutral }

    // ---------- Three or four ----------

    /// Each over its column of figures.
    @ViewBuilder private var heads: some View {
        if size.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 8) {
                ForEach(slice.columns, id: \.letter) { column in
                    head(column) { HStack(spacing: 12) { badge(column); Text(column.with).textRole(.detail) }.frame(maxWidth: .infinity, minHeight: 44, alignment: .leading) }
                }
            }
        } else {
            MeasureRow {
                ForEach(slice.columns, id: \.letter) { column in
                    head(column) {
                        VStack(spacing: 6) {
                            badge(column)
                            Overlapped(Array(column.gets.prefix(2))) { Face(player: $0, size: 26, marked: false) }
                            Text(column.with).textRole(.detail).lineLimit(2).minimumScaleFactor(0.8).multilineTextAlignment(.center)
                        }
                        .frame(maxWidth: .infinity)
                    }
                }
            } corner: {
                Color.clear.frame(height: 1)
            }
        }
    }
    private func badge(_ column: CompareSlice.Column) -> some View { LetterBadge(letter: column.letter, best: column.best.contains(.lineup)) }
    private func head(_ column: CompareSlice.Column, @ViewBuilder _ label: () -> some View) -> some View {
        Button { open(column.deal) } label: { label().contentShape(Rectangle()) }.buttonStyle(.tile).accessibilityLabel(column.spoken)
    }

    /// Its tray, or the builder for one with money or a third team in it.
    private func open(_ deal: DealArg) {
        if let me = app.me?.id, let trade = TradeArg(deal, from: me) { app.trail.open(.trade(trade.key)) } else { app.build(deal) }
    }
}

/// A trade by its letter, whom it is with, and what it does for your lineup.
private struct TradeHalf: View {
    let column: CompareSlice.Column
    @Environment(\.trails) private var trails
    @Environment(\.dynamicTypeSize) private var size
    @ScaledMetric(relativeTo: .footnote) private var names = 38.0

    var body: some View {
        VStack(alignment: trails ? .trailing : .leading, spacing: 0) {
            Outward {
                LetterBadge(letter: column.letter, best: column.best.contains(.lineup))
                Text(column.with).textRole(.label).nameLines(column.with, 2).minimumScaleFactor(0.85)
            }
            .frame(height: size.isAccessibilitySize ? nil : names)
            Outward(alignment: .firstTextBaseline, spacing: 5) {
                Text(column.lineup.text).textRole(.hero).contentTransition(.numericText())
                Text("pts/wk").detailed()
            }
            .lineLimit(1).minimumScaleFactor(0.6).padding(.top, 10)

        }
        .multilineTextAlignment(trails ? .trailing : .leading)
        .frame(maxWidth: .infinity, alignment: trails ? .topTrailing : .topLeading)
        .contentShape(Rectangle())
    }
}

extension CompareSlice.Column {
    fileprivate var with: String { TradeWords.list(partners.map(\.name)) }
    /// "Open trade A with Fourth & Long, plus 2.0 points a week, send Cam Skattebo, get Saquon Barkley".
    fileprivate var spoken: String {
        Spoken.sentence(["Open trade \(letter) with \(with)", lineup.isNone ? nil : "\(Spoken.figure(lineup.text)) points a week", said("send", sends), said("get", gets)])
    }
    private func said(_ verb: String, _ players: [PlayerRef]) -> String? { players.isEmpty ? nil : "\(verb) \(TradeWords.list(players.map(\.name)))" }
}
