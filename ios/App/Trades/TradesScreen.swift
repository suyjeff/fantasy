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
            switch part {
            case .targets: TargetsPart(league: league)
            default: IdeasPart(league: league)
            }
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
        BuildPanel()
        Panel {
            if slice.closed {
                Callout(.insight, title: "Trades Are Closed", TradeWords.closed(slice.deadline), actionTitle: looking ? nil : "Look Anyway") { looking = true }
            }
            if shown {
                Menus {
                    OptionMenu("Sort", selection: $filter.sort, options: TradeSort.allCases.map { .init($0, TradeWords.sort($0)) })
                    OptionMenu("Shape", selection: $filter.shape, options: shapes(slice))
                    OptionMenu("With", selection: $filter.partner, options: partners(slice))
                }
                if slice.search == .running {
                    HStack(spacing: 8) {
                        ProgressView().controlSize(.small)
                        Text("Searching every roster").detailed()
                    }
                    .accessibilityElement(children: .combine)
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

    private func partners(_ slice: TradeIdeasSlice) -> [OptionMenu<TeamID?>.Option] {
        var out = [OptionMenu<TeamID?>.Option(nil, "Any team")]
        for partner in slice.partners where partner.count > 0 || partner.team.id == filter.partner { out.append(.init(partner.team.id, partner.team.name)) }
        return out
    }
    private func shapes(_ slice: TradeIdeasSlice) -> [OptionMenu<TradeShape>.Option] {
        slice.shapes.compactMap { shape in TradeShape(rawValue: shape.key).map { .init($0, $0 == .any ? "Any shape" : shape.label) } }
    }
}

/// One set of players you could get: the best way to pay for them, and the others as a line each.
private struct IdeaPanel: View {
    let group: TradeIdeasSlice.Group
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        Panel {
            if let card = group.versions.first {
                Opens(.trade(card.key), said: Spoken.sentence((TradeWords.spoken(card) + [group.tag]).map { $0.map(Spoken.figure) })) { face(card) }
                if group.versions.count > 1 {
                    Divider()
                    Lines(Array(group.versions.dropFirst())) { other in
                        Opens(.trade(other.key), said: Spoken.sentence(TradeWords.spoken(other).map { $0.map(Spoken.figure) })) {
                            Beside {
                                Text(TradeWords.instead(other)).textRole(.rowDetail).frame(maxWidth: .infinity, alignment: .leading)
                                OddsWord(other.odds.label, other.odds.band)
                                Text(other.gain.text).textRole(.rowFigure).lineLimit(1)
                            }
                        }
                    }
                }
            }
        }
    }

    private func face(_ card: TradeCard) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                Crest(team: card.partner, size: 24)
                Text(card.partner.name).detailed()
                if let tag = group.tag { Tag(tag, tone: .accent) }
                if let graded = card.graded { Tag("You: \(TradeWords.grade(graded))", tone: .accent) }
            }
            let sides = size.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10)) : AnyLayout(HStackLayout(alignment: .top, spacing: 12))
            sides {
                side("Get", card.get)
                side("Send", card.give, money: card.faab)
            }
            Beside(alignment: .firstTextBaseline) {
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    Text(card.gain.text).textRole(.statFigure).toned((card.gain.n ?? 0) > 0 ? .pos : .neutral)
                    Text("pts/wk").detailed()
                }
                if !size.isAccessibilitySize { Spacer(minLength: 0) }
                Text(card.better).detailed()
                OddsWord(card.odds.label, card.odds.band)
            }
        }
        .padding(.vertical, 4)
    }

    private func side(_ title: String, _ players: [DealPlayer], money: Slices.Figure? = nil) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title).detailed()
            ForEach(players, id: \.player.id) { one in
                HStack(spacing: 8) {
                    Face(player: one.player, size: 28)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(one.player.short).textRole(.rowName).lineLimit(1)
                        Text("\(one.player.pos) \(one.perWeek.text)").textRole(.detailFigure).foregroundStyle(Color.ink(.detail)).lineLimit(1)
                    }
                }
            }
            if let money { Text("and \(money.text) FAAB").detailed() }
        }
        .frame(maxWidth: .infinity, alignment: .topLeading)
        .tiled()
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
                Panel {
                    Menus {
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
                        Text(row.add.text).textRole(.rowFigure).toned(.pos).lineLimit(1)
                        if !row.ownerCost.isNone { Text("−\(row.ownerCost.text)").textRole(.detailFigure).foregroundStyle(Color.ink(.detail)).lineLimit(1) }
                    }
                }
            }
        }
    }

    private func needs(_ rows: [NeedRow]) -> some View {
        Panel {
            Lines(rows) { row in
                Opens(.team(row.team.id), said: Spoken.sentence([row.team.name, Spoken.figure(TradeWords.needs(row)), TradeWords.offers(row)])) {
                    HStack(spacing: 10) {
                        Crest(team: row.team, size: 36)
                        VStack(alignment: .leading, spacing: 2) {
                            HStack(spacing: 6) {
                                Text(row.team.name).textRole(.rowName)
                                if row.team.mine { Tag("You", tone: .accent) }
                            }
                            Text(TradeWords.needs(row)).textRole(.rowDetail)
                            if let offers = TradeWords.offers(row) { Text(offers).detailed() }
                        }
                    }
                }
            }
        }
    }
}
