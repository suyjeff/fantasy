import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Up to four trades side by side: a sentence on which is best at what, the measures in columns, and what each one is.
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
        Button(isIn ? "Stop Comparing" : isFull ? "Compare Is Full" : "Compare") { app.compare(deal) }
            .contentAction()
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
        Panel {
            Text(slice.verdict).textRole(.rowName).fixedSize(horizontal: false, vertical: true)
        }
        if slice.columns.count > 1 { Panel { measures } }
        ForEach(slice.columns, id: \.letter) { trade($0) }
    }

    // ---------- Side by side ----------

    private var measures: some View {
        VStack(spacing: 0) {
            if !size.isAccessibilitySize {
                HStack(spacing: 4) {
                    ForEach(slice.columns, id: \.letter) { Text($0.letter).textRole(.sectionHeader).frame(maxWidth: .infinity) }
                }
                .padding(.bottom, 4)
                .accessibilityHidden(true)
            }
            Lines(CompareWords.rows(slice)) { row in
                VStack(alignment: .leading, spacing: 4) {
                    Text([row.title, row.unit].compactMap { $0 }.joined(separator: ", ")).detailed()
                    let across = size.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout(spacing: 4))
                    across { ForEach(row.cells, id: \.letter) { cell($0) } }
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(Spoken.figure(row.spoken))
                .accessibilityAddTraits(.isStaticText)
            }
        }
    }

    /// The best is on a tile as well as in colour.
    private func cell(_ cell: CompareWords.Row.Cell) -> some View {
        Text(size.isAccessibilitySize ? "\(cell.letter)  \(cell.text)" : cell.text)
            .textRole(cell.isWord ? .rowDetail : .rowFigure)
            .toned(cell.leads ? .pos : .neutral)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .padding(.vertical, 6)
            .padding(.horizontal, 4)
            .frame(maxWidth: .infinity, alignment: size.isAccessibilitySize ? .leading : .center)
            .background(cell.leads ? AnyShapeStyle(Color.tile) : AnyShapeStyle(.clear), in: .rect(cornerRadius: 10, style: .continuous))
    }

    // ---------- Each one ----------

    private func trade(_ column: CompareSlice.Column) -> some View {
        Panel("Trade \(column.letter)") {
            ForEach(column.partners, id: \.id) { team in
                HStack(spacing: 8) {
                    Crest(team: team, size: 24)
                    Text(team.name).detailed()
                }
            }
            if column.out { Reasons([Reason("Somebody in it has moved, or the money is spent", .warn)]) }
            players("Get", column.gets)
            players("Send", column.sends)
            if !column.flags.isEmpty { Reasons(column.flags.map { Reason($0) }) }
            Menus {
                Button("Open") { open(column.deal) }.contentAction().accessibilityLabel("Open trade \(column.letter)")
                Button("Remove") { app.compare(column.deal) }.contentAction().accessibilityLabel("Remove trade \(column.letter)")
            }
        }
    }

    @ViewBuilder private func players(_ title: String, _ players: [PlayerRef]) -> some View {
        if !players.isEmpty {
            HStack(spacing: 8) {
                HStack(spacing: -8) { ForEach(players.prefix(3), id: \.id) { Face(player: $0, size: 28) } }
                Text("\(title) \(TradeWords.names(players))").textRole(.rowName).fixedSize(horizontal: false, vertical: true)
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(title) \(TradeWords.list(players.map(\.name)))")
            .accessibilityAddTraits(.isStaticText)
        }
    }

    /// Its tray, or the builder for one with money or a third team in it.
    private func open(_ deal: DealArg) {
        if let me = app.me?.id, let trade = TradeArg(deal, from: me) { app.trail.open(.trade(trade.key)) } else { app.build(deal) }
    }
}
