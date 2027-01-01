import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Deals worth making: whole ones the search has found, and the players elsewhere who would add the most.
struct TradesScreen: View {
    let league: League
    @Environment(AppModel.self) private var app
    // What each page is set to show, here so that it stands while the other is up.
    @State private var ideas = IdeasPart.Filter()
    @State private var targets = TargetsPart.Filter()

    var body: some View {
        let part = app.trail.part(of: .trades) ?? .ideas
        PartedTab(tab: .trades, part: part) {
            Group {
                switch part {
                case .targets: TargetsPart(league: league, filter: $targets)
                default: IdeasPart(league: league, filter: $ideas)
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
    @Binding var filter: Filter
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
        Asked(league, about: .part(.ideas), again: filter, after: found) {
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
                trouble = error.said(or: "Check your connection and try again.")
            }
        }
    }

    @ViewBuilder private func page(_ slice: TradeIdeasSlice) -> some View {
        if slice.closed {
            Panel("Trading Is Closed") {
                Text(TradeWords.closed(slice.deadline)).prose()
                if !looking { Button("Show Ideas") { looking = true }.contentAction(wide: true).padding(.top, 14) }
            }
        }
        if !slice.closed || looking {
            PageHead {
                filters(slice)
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
            if !app.compared.isEmpty {
                Button { app.trail.open(.compare) } label: { ActionChip(CompareWords.open(app.compared.count)) }.buttonStyle(.tile).accessibilityIdentifier("open compare")
            }
            if let discarded = app.discarded { Button {
                    Feel.undo.play()
                    app.build(discarded)
                } label: { ActionChip("Undo Discard") }.buttonStyle(.tile) }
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
                    foot(card, over: false).padding(.top, 4)
                }
                .padding([.horizontal, .top], Card.inset)
                .padding(.bottom, foot)
                .ground(.panel, in: Card.shape)
            }
            // A button of its own over the one it is on.
            .overlay(alignment: .bottomLeading) {
                if group.versions.count > 1 { foot(card, over: true).padding(.horizontal, Card.inset).padding(.bottom, foot) }
            }
            .onPage()
        }
    }

    /// Under the pills, which are 28 points tall in rows of 44.
    private let foot: CGFloat = 12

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
        WithUnit(card.gain.text, unit, tone: (card.gain.n ?? 0) > 0 ? .pos : .neutral)
    }

    /// How likely it is, and the other ways to pay for them, clear of the corner the build button floats in. Laid out twice
    /// the same: on the card without the menu, and over it with nothing but.
    private func foot(_ card: TradeCard, over: Bool) -> some View {
        ViewThatFits(in: .horizontal) {
            if let extra = extra(card), !size.isAccessibilitySize { foot(card, extra, over: over) }
            foot(card, nil, over: over)
        }
        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
    }
    private func foot(_ card: TradeCard, _ extra: String?, over: Bool) -> some View {
        Beside(spacing: 6) {
            Pill(card.odds).opacity(over ? 0 : 1).allowsHitTesting(false)
            if let extra { Pill(extra).opacity(over ? 0 : 1).allowsHitTesting(false) }
            if group.versions.count > 1 { if over { others } else { offers.hidden() } }
        }
        .fixedSize(horizontal: !size.isAccessibilitySize, vertical: false)
    }
    /// What you said of it, or else what it is the best at.
    private func extra(_ card: TradeCard) -> String? { card.graded.map { "Your guess: \(TradeWords.grade($0))" } ?? group.tag }

    private var offers: some View {
        let count = group.versions.count - 1
        return Pill(count == 1 ? "1 other offer" : "\(count) other offers", arrow: .down).frame(minHeight: 44)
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

    struct Filter {
        var listing = Listing.players
        var pos = "ALL"
    }

    let league: League
    @Binding var filter: Filter

    var body: some View {
        Asked(league, about: .part(.targets)) {
            try await league.ask(.targets, TargetsArg(limit: 60))
        } content: { slice in
            PartPage(league: league) {
                PageHead {
                    FilterRow {
                        OptionMenu("Show", selection: $filter.listing, options: Listing.allCases.map { .init($0, $0.rawValue) })
                        if filter.listing == .players { OptionMenu("Position", selection: $filter.pos, options: TradeWords.positions(slice).map { .init($0, SearchWords.position($0)) }) }
                    }
                }
                if filter.listing == .players { players(TradeWords.targets(slice.rows, at: filter.pos)) } else { needs(slice.needs) }
                UnderButton()
            }
        }
    }

    @ViewBuilder private func players(_ rows: [TargetRow]) -> some View {
        if rows.isEmpty {
            EmptyState("No Upgrades at This Position", icon: .nobody, detail: "No player on another team would start for you. Choose another position.").padding(.top, 60)
        } else {
            FigureKey("Player", "Pts/wk gained")
            ForEach(rows.enumerated(), id: \.element.player.id) { index, row in
                PlayerLine(
                    row.player, detail: Self.owner(row), note: row.form.map { [$0.label, $0.text].compactMap { $0 }.joined(separator: ": ") },
                    opens: row.team == nil ? .waiver(row.player.id) : nil,
                    said: [
                        row.team?.name ?? "free agent", "you gain \(Spoken.figure(row.add.text)) points a week", row.ownerCost.isNone ? nil : "they lose \(row.ownerCost.text)", row.form?.text,
                    ]
                ) {
                    RowFigures(row.add.text, tone: .pos)
                }
                .cardRow(first: false, last: index == rows.count - 1)
            }
        }
    }

    /// "Square Corners, loses 13.5".
    private static func owner(_ row: TargetRow) -> String {
        guard let team = row.team else { return "Free agent" }
        return row.ownerCost.isNone ? team.name : "\(team.name), loses \(row.ownerCost.text)"
    }

    @ViewBuilder private func needs(_ rows: [NeedRow]) -> some View {
        FigureKey("Team", "Pts/wk below average")
        ForEach(rows.enumerated(), id: \.element.team.id) { index, row in
            let big = row.holes.filter(\.big)
            Opens(.team(row.team.id), said: Spoken.sentence([row.team.name, row.team.mine ? "your team" : nil, Spoken.figure(TradeWords.needs(row)), TradeWords.offers(row)])) {
                ListRow(row.team.name, detail: TradeWords.offers(row) ?? (big.isEmpty ? "No big needs" : nil), mine: row.team.mine) {
                    Crest(team: row.team)
                } figures: {
                    HStack(spacing: Card.seam) {
                        ForEach(big.prefix(3), id: \.pos) { hole in
                            VStack(spacing: 0) {
                                Text(TradeWords.short(hole.pts)).textRole(.smallFigure)
                                Text(hole.pos).detailed()
                            }
                            .lineLimit(1)
                            .padding(.horizontal, 8)
                            .padding(.vertical, 5)
                            .ground(.box, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                        }
                    }
                }
            }
            .cardRow(first: false, last: index == rows.count - 1)
        }
    }
}
