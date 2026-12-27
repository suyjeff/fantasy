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
            .toolbar { ToolbarItem(placement: .topBarTrailing) { BuildButton() } }
        }
    }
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
            PartPage(league: league) { page(slice) }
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
        let shown = !slice.closed || looking
        PageHead {
            if slice.closed {
                Callout(.insight, title: "Trades Are Closed", TradeWords.closed(slice.deadline), actionTitle: looking ? nil : "Look Anyway") { looking = true }
            }
            if shown {
                FilterRow {
                    menu(slice)
                    if let discarded = app.discarded { Button("Undo Discard") { app.build(discarded) }.contentAction() }
                    if !app.compared.isEmpty { Button(CompareWords.open(app.compared.count)) { app.trail.open(.compare) }.contentAction().accessibilityIdentifier("open compare") }
                    if slice.search == .running {
                        HStack(spacing: 6) {
                            ProgressView().controlSize(.small)
                            Text("Searching").detailed()
                        }
                        .padding(.leading, 4)
                        .accessibilityElement(children: .combine)
                    }
                }
                if let trouble {
                    Text(trouble).textRole(.rowDetail).toned(.neg)
                    Button("Try Again") { tries += 1 }.contentAction()
                }
            }
        }
        if shown {
            ForEach(slice.cards, id: \.key) { group in IdeaPanel(group: group) }
            if slice.cards.isEmpty, slice.search == .done { EmptyState("No Trades Found", icon: .trades, detail: "Nothing here helps you and stands a chance.").padding(.top, 60) }
        }
    }

    /// The order, the shape and the team, all in one menu that says what is chosen.
    private func menu(_ slice: TradeIdeasSlice) -> some View {
        let shapes = slice.shapes.compactMap { shape in TradeShape(rawValue: shape.key).map { (key: $0, name: $0 == .any ? "Any Shape" : shape.label) } }
        let teams = slice.partners.filter { $0.count > 0 || $0.team.id == filter.partner }.map(\.team)
        let shape = filter.shape == .any ? nil : shapes.first { $0.key == filter.shape }?.name
        let team = teams.first { $0.id == filter.partner }?.name
        let chosen = [TradeWords.sort(filter.sort), shape, team].compactMap { $0 }
        return Menu {
            Picker("Order", selection: $filter.sort) { ForEach(TradeSort.allCases, id: \.self) { Text(TradeWords.sort($0)).tag($0) } }.pickerStyle(.inline)
            Section("Only") {
                Picker(shape ?? "Any Shape", selection: $filter.shape) { ForEach(shapes, id: \.key) { Text($0.name).tag($0.key) } }.pickerStyle(.menu)
                Picker(team ?? "Any Team", selection: $filter.partner) {
                    Text("Any Team").tag(TeamID?.none)
                    ForEach(teams, id: \.id) { Text($0.name).tag(TeamID?.some($0.id)) }
                }
                .pickerStyle(.menu)
            }
        } label: {
            MenuChip(chosen.joined(separator: " · "))
        }
        .accessibilityLabel("Show")
        .accessibilityValue(chosen.joined(separator: ", "))
        .sensoryFeedback(.tick, trigger: filter)
    }
}

/// One set of players you could get: the best way to pay for them, and the others in a box each.
private struct IdeaPanel: View {
    let group: TradeIdeasSlice.Group
    @Environment(\.dynamicTypeSize) private var size
    @Environment(AppModel.self) private var app

    var body: some View {
        Panel {
            if let card = group.versions.first {
                Opens(.trade(card.key), said: Spoken.sentence((TradeWords.spoken(card) + [group.tag]).map { $0.map(Spoken.figure) })) { face(card) }
                if group.versions.count > 1 {
                    Text("Or send").detailed().padding(.top, 4)
                    ForEach(group.versions.dropFirst(), id: \.key) { instead($0) }
                }
            }
        }
    }

    private func face(_ card: TradeCard) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Beside {
                HStack(spacing: 10) {
                    Crest(team: card.partner, size: 32)
                    Text(card.partner.name).textRole(.sectionHeader)
                }
                if !size.isAccessibilitySize { Spacer(minLength: 0) }
                if let graded = card.graded { Tag("You: \(TradeWords.grade(graded))", tone: .accent) } else if let tag = group.tag { Tag(tag, tone: .accent) }
            }
            let sides = size.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(alignment: .top, spacing: 8))
            sides {
                side("Get", card.get)
                side("Send", card.give, money: card.faab)
            }
            .fixedSize(horizontal: false, vertical: true)
            Beside(alignment: .firstTextBaseline) {
                OddsWord(card.odds.label, card.odds.band)
                if !size.isAccessibilitySize { Spacer(minLength: 0) }
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    Text(card.gain.text).textRole(.statFigure).toned((card.gain.n ?? 0) > 0 ? .pos : .neutral)
                    Text("pts/wk").detailed()
                }
                .lineLimit(1)
            }
        }
        .padding(.vertical, 2)
    }

    private func side(_ title: String, _ players: [DealPlayer], money: Slices.Figure? = nil) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title).detailed()
            ForEach(players, id: \.player.id) { one in
                HStack(alignment: .top, spacing: 8) {
                    Face(player: one.player, size: 32)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(one.player.short).textRole(.rowName).fixedSize(horizontal: false, vertical: true)
                        Text("\(one.player.pos) \(one.perWeek.text)").textRole(.detailFigure).foregroundStyle(Color.ink(.detail)).lineLimit(1)
                    }
                }
            }
            if let money { Text("and \(money.text) FAAB").detailed() }
        }
        .tiled()
    }

    /// The same players for somebody else of yours.
    private func instead(_ card: TradeCard) -> some View {
        Button {
            app.trail.open(.trade(card.key))
        } label: {
            Beside {
                HStack(spacing: 10) {
                    HStack(spacing: -8) { ForEach(card.give.prefix(3), id: \.player.id) { Face(player: $0.player, size: 28, marked: false) } }
                    Text(TradeWords.names(card.give.map(\.player))).textRole(.rowName).fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                OddsWord(card.odds.label, card.odds.band)
                Text(card.gain.text).textRole(.rowFigure).lineLimit(1)
            }
            .tiled()
        }
        .buttonStyle(.tile)
        .accessibilityLabel(Spoken.sentence(TradeWords.spoken(card).map { $0.map(Spoken.figure) }))
        .accessibilityIdentifier("open trade/\(card.key)")
    }
}

// ---------- Targets ----------

private struct TargetsPart: View {
    enum Listing: String, CaseIterable {
        case players = "Players", needs = "Team needs"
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
                    Text(listing == .players ? "Points a week he adds to your best lineup, and what his team loses" : "Points a week each position trails the league, and who they could spare").detailed()
                }
                if listing == .players { players(TradeWords.targets(slice.rows, at: pos)) } else { needs(slice.needs) }
            }
        }
    }

    @ViewBuilder private func players(_ rows: [TargetRow]) -> some View {
        if rows.isEmpty {
            EmptyState("Nobody Would Start for You", icon: .nobody).padding(.top, 60)
        } else {
            Panel {
                Lines(rows) { row in
                    PlayerLine(
                        row.player, detail: row.team?.name ?? "Free agent", note: row.form.map { [$0.label, $0.text].compactMap { $0 }.joined(separator: ": ") },
                        opens: row.team == nil ? .waiver(row.player.id) : nil,
                        said: [row.team?.name ?? "free agent", "adds \(Spoken.figure(row.add.text))", row.ownerCost.isNone ? nil : "they lose \(row.ownerCost.text)", row.form?.text]
                    ) {
                        RowFigures(row.add.text, under: row.ownerCost.isNone ? nil : "−\(row.ownerCost.text)", tone: .pos)
                    }
                }
            }
        }
    }

    private func needs(_ rows: [NeedRow]) -> some View {
        Panel {
            Lines(rows) { row in
                Opens(.team(row.team.id), said: Spoken.sentence([row.team.name, Spoken.figure(TradeWords.needs(row)), TradeWords.offers(row)])) {
                    ListRow(row.team.name, note: TradeWords.offers(row)) {
                        Crest(team: row.team, size: 36)
                    } detail: {
                        Beside(alignment: .firstTextBaseline, spacing: 6) {
                            if row.team.mine { Tag("You", tone: .accent) }
                            Text(TradeWords.needs(row)).textRole(.rowDetail)
                        }
                    } figures: {}
                }
            }
        }
    }
}
