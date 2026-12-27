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
        Button { app.compare(deal) } label: { Label(isIn ? "Comparing" : isFull ? "Compare Is Full" : "Compare", icon: isIn ? .check : .compare) }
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
        Panel {
            Text(slice.verdict).textRole(.rowName).fixedSize(horizontal: false, vertical: true)
        }
        if slice.columns.count > 1 { Panel { measures } }
        ForEach(slice.columns, id: \.letter) { trade($0) }
    }

    // ---------- Side by side ----------

    private var measures: some View {
        VStack(spacing: 8) {
            if !size.isAccessibilitySize {
                HStack(spacing: 4) {
                    Spacer(minLength: 0)
                    ForEach(slice.columns, id: \.letter) { LetterBadge(letter: $0.letter).frame(width: column) }
                }
                .padding(.bottom, 4)
                .accessibilityHidden(true)
            }
            ForEach(CompareWords.rows(slice), id: \.title) { row in
                let across = size.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout(spacing: 4))
                across {
                    VStack(alignment: .leading, spacing: 0) {
                        Text(row.title).textRole(.rowName).fixedSize(horizontal: false, vertical: true)
                        if let unit = row.unit { Text(unit).detailed() }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    ForEach(row.cells, id: \.letter) { cell($0) }
                }
                .frame(minHeight: 44)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(Spoken.figure(row.spoken))
                .accessibilityAddTraits(.isStaticText)
            }
        }
    }

    /// Four leave each other less room than two do.
    private var column: CGFloat { slice.columns.count > 3 ? 52 : slice.columns.count > 2 ? 62 : 78 }

    /// The best is filled in.
    private func cell(_ cell: CompareWords.Row.Cell) -> some View {
        Text(size.isAccessibilitySize ? "\(cell.letter)  \(cell.text)" : cell.text)
            .textRole(cell.isWord ? .chip : .rowFigure)
            .foregroundStyle(cell.leads ? Color.ink(.onAccent) : Color.primary)
            .lineLimit(1)
            .minimumScaleFactor(0.6)
            .padding(.vertical, 6)
            .padding(.horizontal, 6)
            .frame(width: size.isAccessibilitySize ? nil : column)
            .background(cell.leads ? AnyShapeStyle(Color.ink(.up)) : AnyShapeStyle(.clear), in: .rect(cornerRadius: 10, style: .continuous))
    }

    // ---------- Each one ----------

    private func trade(_ column: CompareSlice.Column) -> some View {
        Panel {
            HStack(alignment: .top, spacing: 10) {
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    LetterBadge(letter: column.letter)
                    Text(TradeWords.list(column.partners.map(\.name))).textRole(.sectionHeader).fixedSize(horizontal: false, vertical: true)
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("Trade \(column.letter), \(TradeWords.list(column.partners.map(\.name)))")
                .accessibilityAddTraits(.isHeader)
                Spacer(minLength: 0)
                Button { app.compare(column.deal) } label: { Cross() }
                    .buttonStyle(.tile)
                    .accessibilityLabel("Remove trade \(column.letter)")
                    .padding(.top, -8)
                    .padding(.trailing, -9)
            }
            if column.out { Reasons([Reason("Somebody in it has moved, or the money is spent", .warn)]) }
            Button { open(column.deal) } label: {
                HStack(spacing: 8) {
                    VStack(alignment: .leading, spacing: 10) {
                        players("Get", column.gets)
                        players("Send", column.sends)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    IconImage(.forward, size: 18).foregroundStyle(Color.ink(.detail))
                }
                .tiled()
            }
            .buttonStyle(.tile)
            .accessibilityLabel(Spoken.sentence(["Open trade \(column.letter)", said("get", column.gets), said("send", column.sends)]))
            if !column.flags.isEmpty { Reasons(column.flags.map { Reason($0) }) }
        }
    }

    private func said(_ verb: String, _ players: [PlayerRef]) -> String? { players.isEmpty ? nil : "\(verb) \(TradeWords.list(players.map(\.name)))" }

    @ViewBuilder private func players(_ title: String, _ players: [PlayerRef]) -> some View {
        if !players.isEmpty {
            VStack(alignment: .leading, spacing: 4) {
                Text(title).detailed()
                HStack(spacing: 8) {
                    HStack(spacing: -8) { ForEach(players.prefix(3), id: \.id) { Face(player: $0, size: 28, marked: players.count == 1) } }
                    Text(TradeWords.names(players)).textRole(.rowName).fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    /// Its tray, or the builder for one with money or a third team in it.
    private func open(_ deal: DealArg) {
        if let me = app.me?.id, let trade = TradeArg(deal, from: me) { app.trail.open(.trade(trade.key)) } else { app.build(deal) }
    }
}
