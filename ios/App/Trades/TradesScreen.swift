import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Deals worth making: whole ones the search has found, and the players elsewhere who would add the most.
struct TradesScreen: View {
    let league: League
    @Environment(AppModel.self) private var app

    var body: some View {
        let part = app.trail.part(of: .trades) ?? .ideas
        PartedTab(tab: .trades, part: part) {
            Group {
                switch part {
                case .targets: TargetsPart(league: league)
                default: IdeasPart(league: league)
                }
            }
            .overlay(alignment: .bottomTrailing) { BuildButton(live: league.week.flatMap { WeekWords.live($0.slice) } != nil) }
        }
    }
}

/// So that a list's end comes clear of the button over it.
private struct UnderButton: View {
    var body: some View { Color.clear.frame(height: 64).accessibilityHidden(true) }
}

// ---------- Ideas ----------

private struct IdeasPart: View {
    struct Filter: Hashable {
        var sort = TradeSort.mine
        var shape = TradeShape.any
        var partner: TeamID?
    }

    let league: League
    @State private var filter = Filter()
    /// How often the search has had more to show.
    @State private var found = 0
    @State private var trouble: String?
    @State private var tries = 0
    /// Closed for the season, they are only for looking at.
    @State private var looking = false
    @Environment(AppModel.self) private var app

    var body: some View {
        // `Asked` says why.
        let _ = trouble
        Asked(league, about: .part(.ideas), again: [AnyHashable(filter), AnyHashable(found)]) {
            try await league.ask(.tradeIdeas, TradeIdeasArg(sort: filter.sort, shape: filter.shape, partner: filter.partner, limit: 40))
        } content: { slice in
            PartPage(league: league) {
                page(slice)
                UnderButton()
            }
        }
        .task(id: [league.round, tries]) {
            do {
                trouble = nil
                for try await _ in try await league.run(.trades) { found += 1 }
            } catch is CancellationError {
                // The tab was left, or the league is built again, which starts it over.
            } catch {
                trouble = error.localizedDescription
            }
        }
    }

    @ViewBuilder private func page(_ slice: TradeIdeasSlice) -> some View {
        if slice.closed {
            Panel("Trade Deadline Passed") {
                Text(TradeWords.closed(slice.deadline)).textRole(.prose).fixedSize(horizontal: false, vertical: true)
                if !looking { Button("Show Ideas") { looking = true }.contentAction(wide: true).padding(.top, 14) }
            }
        }
        if !slice.closed || looking {
            PageHead {
                filters(slice)
                if app.discarded != nil || !app.compared.isEmpty {
                    Beside(spacing: 8) {
                        if !app.compared.isEmpty { Button(CompareWords.open(app.compared.count)) { app.trail.open(.compare) }.contentAction().accessibilityIdentifier("open compare") }
                        if let discarded = app.discarded { Button("Undo Discard") { app.build(discarded) }.contentAction() }
                    }
                }
                if slice.search == .running, trouble == nil {
                    HStack(spacing: 8) {
                        ProgressView().controlSize(.small)
                        Text("Searching").detailed()
                    }
                    .frame(maxWidth: .infinity, minHeight: 32)
                    .accessibilityElement(children: .combine)
                }
            }
            if let trouble {
                Panel {
                    Reasons([Reason(trouble, .warn)])
                    Button("Try Again") { tries += 1 }.contentAction(wide: true).padding(.top, 14)
                }
            }
            ForEach(slice.cards, id: \.key) { IdeaCard(group: $0) }
            if slice.cards.isEmpty, slice.search == .done {
                EmptyState("No Trades Found", icon: .trades, detail: "No trade found helps you and is likely to be accepted. Build your own instead.").padding(.top, 60)
            }
        }
    }

    private func filters(_ slice: TradeIdeasSlice) -> some View {
        let shapes = slice.shapes.compactMap { shape in TradeShape(rawValue: shape.key).map { (key: $0, name: $0 == .any ? "Any Size" : shape.label) } }
        let teams = slice.partners.filter { $0.count > 0 || $0.team.id == filter.partner }.map(\.team)
        return FilterRow {
            OptionMenu("Sort", selection: $filter.sort, options: TradeSort.allCases.map { .init($0, TradeWords.sort($0)) })
            OptionMenu("Size", selection: $filter.shape, options: shapes.map { .init($0.key, $0.name) })
            OptionMenu("Team", selection: $filter.partner, options: [.init(nil, "Any Team")] + teams.map { .init($0.id, $0.name) })
        }
    }
}

/// One set of players you could get: the best way to pay for them, which the card opens, and a menu of the others.
private struct IdeaCard: View {
    let group: TradeIdeasSlice.Group
    @Environment(\.dynamicTypeSize) private var size
    @Environment(AppModel.self) private var app

    var body: some View {
        if let card = group.versions.first {
            Opens(.trade(card.key), said: Spoken.sentence((TradeWords.spoken(card) + [extra(card)]).map { $0.map(Spoken.figure) }), press: .tile) {
                VStack(alignment: .leading, spacing: 0) {
                    head(card).padding(.bottom, 10)
                    TradePair(first: .init("You send", card.give, money: card.faab?.text), second: .init("You get", card.get))
                    foot(card).padding(.top, 4)
                }
                .padding([.horizontal, .top], Card.inset)
                .padding(.bottom, foot)
                .ground(.panel, in: RoundedRectangle(cornerRadius: Card.radius, style: .continuous))
            }
            // A button of its own over the one it is on.
            .overlay(alignment: size.isAccessibilitySize ? .bottomLeading : .bottomTrailing) {
                if group.versions.count > 1 { others.padding(.horizontal, Card.inset).padding(.bottom, foot) }
            }
            .onPage()
        }
    }

    /// Under the pills, which are 24 points tall in rows of 44.
    private let foot: CGFloat = 10

    private func head(_ card: TradeCard) -> some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 10) {
                who(card).fixedSize(horizontal: !size.isAccessibilitySize, vertical: false)
                Spacer(minLength: 0)
                gain(card, unit: "pts/wk")
            }
            // A long name takes the unit's room before it is cut.
            Beside {
                who(card)
                if !size.isAccessibilitySize { Spacer(minLength: 0) }
                gain(card, unit: size.isAccessibilitySize ? "pts/wk" : nil)
            }
        }
    }
    private func who(_ card: TradeCard) -> some View {
        HStack(spacing: 10) {
            Crest(team: card.partner, size: 32)
            Text(card.partner.name).textRole(.title).lineLimit(size.isAccessibilitySize ? 3 : 1).minimumScaleFactor(0.85)
        }
    }
    private func gain(_ card: TradeCard, unit: String?) -> some View {
        WithUnit(card.gain.text, unit, role: .lead, tone: (card.gain.n ?? 0) > 0 ? .pos : .neutral)
    }

    private func foot(_ card: TradeCard) -> some View {
        Beside(spacing: 8) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 6) {
                    Pill(card.odds)
                    if let extra = extra(card) { Pill(extra) }
                }
                Pill(card.odds)
            }
            .layoutPriority(1)
            if !size.isAccessibilitySize { Spacer(minLength: 0) }
            // Room for the menu that is laid over it.
            if group.versions.count > 1 { offers.hidden() }
        }
        .frame(minHeight: 44)
    }
    /// What you said of it, or else what it is the best at.
    private func extra(_ card: TradeCard) -> String? { card.graded.map { "Your guess: \(TradeWords.grade($0))" } ?? group.tag }

    private var offers: some View {
        let count = group.versions.count - 1
        return Pill(count == 1 ? "1 other offer" : "\(count) other offers", tone: .accent, opens: true).frame(minHeight: 44)
    }
    private var others: some View {
        Menu {
            Section("Other Offers") {
                ForEach(group.versions.dropFirst(), id: \.key) { card in
                    Button { app.trail.open(.trade(card.key)) } label: {
                        Text("Send \(TradeWords.names(card.give.map(\.player)))\(card.faab.map { ", \($0.text) FAAB" } ?? "")")
                        Text("\(card.gain.text) pts/wk, \(card.odds.label)")
                    }
                    .accessibilityIdentifier("open trade/\(card.key)")
                }
            }
        } label: {
            offers.contentShape(Rectangle())
        }
    }
}

// ---------- Targets ----------

private struct TargetsPart: View {
    enum Listing: String, CaseIterable {
        case players = "Players", needs = "Team Needs"
    }

    let league: League
    @State private var listing = Listing.players
    @State private var pos = "ALL"

    var body: some View {
        Asked(league, about: .part(.targets)) {
            try await league.ask(.targets, TargetsArg(limit: 60))
        } content: { slice in
            PartPage(league: league) {
                PageHead {
                    FilterRow {
                        OptionMenu("Show", selection: $listing, options: Listing.allCases.map { .init($0, $0.rawValue) })
                        if listing == .players { OptionMenu("Position", selection: $pos, options: TradeWords.positions(slice).map { .init($0, SearchWords.position($0)) }) }
                    }
                }
                if listing == .players { players(TradeWords.targets(slice.rows, at: pos)) } else { needs(slice.needs) }
                UnderButton()
            }
        }
    }

    @ViewBuilder private func players(_ rows: [TargetRow]) -> some View {
        if rows.isEmpty {
            EmptyState("No Upgrades at This Position", icon: .nobody, detail: "No player on another team would start for you. Choose another position.").padding(.top, 60)
        } else {
            head {
                // As the figures under it stand: what you gain, over what they lose.
                Text("You gain, pts/wk").foregroundStyle(Ink.words)
                Text("They lose")
            }
            ForEach(Array(rows.enumerated()), id: \.element.player.id) { index, row in
                PlayerLine(
                    row.player, detail: row.team?.name ?? "Free agent", note: row.form.map { [$0.label, $0.text].compactMap { $0 }.joined(separator: ": ") },
                    opens: row.team == nil ? .waiver(row.player.id) : nil,
                    said: [
                        row.team?.name ?? "free agent", "you gain \(Spoken.figure(row.add.text)) points a week", row.ownerCost.isNone ? nil : "they lose \(row.ownerCost.text)", row.form?.text,
                    ]
                ) {
                    RowFigures(row.add.text, under: row.ownerCost.isNone ? nil : "−\(row.ownerCost.text)", tone: .pos)
                }
                .cardRow(first: false, last: index == rows.count - 1)
            }
        }
    }

    @ViewBuilder private func needs(_ rows: [NeedRow]) -> some View {
        head { Text("Needs, pts/wk") }
        ForEach(Array(rows.enumerated()), id: \.element.team.id) { index, row in
            let big = row.holes.filter(\.big)
            Opens(.team(row.team.id), said: Spoken.sentence([row.team.name, row.team.mine ? "your team" : nil, Spoken.figure(TradeWords.needs(row)), TradeWords.offers(row)])) {
                ListRow(row.team.name, detail: TradeWords.offers(row) ?? (big.isEmpty ? "No big needs" : nil), mine: row.team.mine) {
                    Crest(team: row.team)
                } figures: {
                    HStack(spacing: 12) {
                        ForEach(big.prefix(3), id: \.pos) { hole in
                            VStack(alignment: .trailing, spacing: 0) {
                                Text(hole.pts.text).textRole(.detailFigure, weight: .medium)
                                Text(hole.pos).textRole(.unit).foregroundStyle(Ink.detail)
                            }
                            .lineLimit(1)
                        }
                    }
                }
            }
            .cardRow(first: false, last: index == rows.count - 1)
        }
    }

    /// The first row of a long card: what its figures are, over them.
    private func head(@ViewBuilder _ key: () -> some View) -> some View {
        VStack(alignment: .trailing, spacing: 0) { key() }
            .textRole(.unit)
            .foregroundStyle(Ink.detail)
            .frame(maxWidth: .infinity, alignment: .trailing)
            .accessibilityHidden(true)
            .padding(.vertical, 4)
            .cardRow(first: true, last: false)
    }
}
