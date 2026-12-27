import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// A trade put together by hand: each team and what it sends, with what it comes to always in view. Swiping it down puts it
/// over the tab bar; only Discard throws it away, and that can be taken back.
struct Builder: View {
    let app: AppModel
    let league: League
    @State private var path: [TeamID] = []
    @State private var teams: [TeamRef] = []
    @State private var trouble: String?
    @State private var isSharing = false
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        // `Asked` says why.
        let _ = (teams, trouble)
        NavigationStack(path: $path) {
            Group {
                if let deal = app.deal {
                    Asked(league, about: .tab(.trades), again: DraftKey(deal)) {
                        try await league.ask(.deal, PriceArg(deal))
                    } content: { slice in
                        page(slice).safeAreaInset(edge: .bottom, spacing: 0) { Verdict(slice: slice) }
                    }
                } else {
                    EmptyState("No Trade", icon: .trades)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color.page)
            .navigationTitle("Trade Builder")
            .navigationBarTitleDisplayMode(.inline)
            .navigationDestination(for: TeamID.self) { DealRosterPage(team: $0, league: league, edit: edit) }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { Button { dismiss() } label: { Label("Minimize", icon: .down) } }
                ToolbarItem(placement: .topBarTrailing) { Button("Discard", role: .destructive) { app.discard() } }
            }
        }
        .sheet(isPresented: $isSharing) {
            if let deal = app.deal {
                NavigationStack {
                    ShareTrade(deal: deal, about: .share(""), league: league)
                        .navigationBarTitleDisplayMode(.inline)
                        .toolbar { ToolbarItem(placement: .topBarLeading) { Button { isSharing = false } label: { Label("Close", icon: .close) } } }
                }
                .environment(app)
                .environment(TraySize())
            }
        }
        .environment(app)
        .task(id: league.round) { if let slice = try? await league.ask(.standings) { teams = slice.rows.map(\.team) } }
    }

    @ViewBuilder private func page(_ slice: DealSlice) -> some View {
        let free = teams.filter { !slice.deal.teams.contains($0.id) }
        ScrollView {
            VStack(spacing: 0) {
                if let trouble { Panel { Text(trouble).textRole(.rowDetail).toned(.neg) } }
                if slice.deal.teams.count == 1 {
                    Panel("Trade With") {
                        Lines(free) { team in
                            Button { edit(.add(team.id, in: slice.deal)) } label: {
                                HStack(spacing: 10) {
                                    Crest(team: team, size: 36)
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(team.name).textRole(.rowName)
                                        Text(team.owner).detailed()
                                    }
                                }
                                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.row)
                            .accessibilityIdentifier("with \(team.id)")
                        }
                    }
                } else {
                    ForEach(slice.deal.teams, id: \.self) { id in
                        if let team = teams.first(where: { $0.id == id }) {
                            SidePanel(team: team, slice: slice, teams: teams, edit: edit) { path.append(id) }
                        }
                    }
                    if slice.deal.teams.count < 4, !free.isEmpty {
                        Panel {
                            Menu("Add a Team") { ForEach(free, id: \.id) { team in Button(team.name) { edit(.add(team.id, in: slice.deal)) } } }
                                .frame(minHeight: 44)
                        }
                    }
                    let wrong = problems(slice)
                    if !wrong.isEmpty { Panel("Problems") { Reasons(wrong) } }
                    ForEach(slice.sides.filter { !$0.team.mine }, id: \.team.id) { TheirSide(side: $0) }
                    GradePanel(slice: slice, league: league)
                    if slice.active {
                        Panel {
                            Menus {
                                CompareButton(deal: slice.deal)
                                Button("Share") { isSharing = true }.contentAction()
                            }
                        }
                    }
                }
            }
        }
    }

    private func problems(_ slice: DealSlice) -> [Reason] {
        guard let mine = slice.sides.first(where: { $0.team.mine }) else { return [] }
        var out = mine.problems.map { Reason($0, .warn) }
        if !mine.cuts.isEmpty { out.append(Reason("You'd drop \(TradeWords.names(mine.cuts))", .warn)) }
        return out
    }

    /// The rules of what goes where are the engine's.
    private func edit(_ change: EditDealArg) {
        Task {
            do {
                app.edit(try await league.ask(.editDeal, change).deal)
                trouble = nil
            } catch is CancellationError {
            } catch {
                trouble = error.localizedDescription
            }
        }
    }
}

/// One team's side: whom it sends, and the way to its roster.
private struct SidePanel: View {
    let team: TeamRef
    let slice: DealSlice
    let teams: [TeamRef]
    let edit: @MainActor (EditDealArg) -> Void
    let pick: () -> Void

    var body: some View {
        let side = slice.sides.first { $0.team.id == team.id }
        Panel {
            HStack(spacing: 10) {
                Crest(team: team, size: 28)
                Text(team.mine ? "You Send" : "\(team.name) Sends").textRole(.sectionHeader).accessibilityAddTraits(.isHeader)
                Spacer(minLength: 8)
                if !team.mine {
                    Button { edit(.drop(team.id, in: slice.deal)) } label: { cross }
                        .accessibilityLabel("Remove \(team.name)")
                }
            }
            Lines(side?.sends ?? []) { sent in
                HStack(spacing: 8) {
                    Face(player: sent.player)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(sent.player.name).textRole(.rowName)
                        HStack(spacing: 6) {
                            PosTag(sent.player.pos)
                            Text("\(sent.perWeek.text) pts/wk").detailed()
                        }
                        if slice.deal.teams.count > 2 { destination(sent) }
                    }
                    Spacer(minLength: 8)
                    Button { edit(.toggle(sent.player.id, in: slice.deal)) } label: { cross }
                        .accessibilityLabel("Take out \(sent.player.name)")
                }
            }
            if let paid = slice.deal.faab.first(where: { $0.from == team.id }), paid.dollars > 0 {
                Text("$\(paid.dollars) FAAB\(slice.deal.teams.count > 2 ? " to \(name(paid.to))" : "")").textRole(.rowName)
            }
            Button(side?.sends.isEmpty == false ? "Change Players" : "Pick Players", action: pick).contentAction()
                .accessibilityLabel("Pick players from \(team.name)")
                .accessibilityIdentifier("roster \(team.id)")
        }
    }

    private var cross: some View { IconImage(.close, size: 24).frame(minWidth: 44, minHeight: 44).contentShape(Rectangle()) }

    private func destination(_ sent: DealPlayer) -> some View {
        Menu("To \(name(sent.to))") {
            ForEach(slice.deal.teams.filter { $0 != team.id }, id: \.self) { id in
                Button(name(id)) { edit(.send(sent.player.id, to: id, in: slice.deal)) }
            }
        }
        .frame(minHeight: 44)
    }
    private func name(_ id: TeamID) -> String { teams.first { $0.id == id }?.name ?? "" }
}

/// What it comes to, always in view: your gain, theirs in a word, and yours with your own reads.
private struct Verdict: View {
    let slice: DealSlice
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            if slice.active {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(slice.net.text).textRole(.statFigure).contentTransition(.numericText())
                    if !size.isAccessibilitySize { Text("pts/wk for you").detailed() }
                    Spacer(minLength: 8)
                    if let odds = slice.odds { OddsWord(odds.label, odds.band) }
                }
                Text(slice.unpriced ? "No weeks left to price" : slice.word).detailed()
                if let yours = slice.yours { Text("\(yours.text) with your reads").textRole(.rowDetail).toned(.accent) }
            } else {
                Text(slice.deal.teams.count > 1 ? "Pick players from either side" : "Pick a team to trade with").textRole(.rowName)
            }
        }
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
        .padding(.horizontal, 18)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .glassEffect(.regular, in: .rect(cornerRadius: 24))
        .padding(.horizontal, 12)
        .padding(.bottom, 8)
        .motion(.settle, value: slice.net.text)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(TradeWords.verdict(slice).map(Spoken.figure).joined(separator: ", "))
        .accessibilityAddTraits([.isStaticText, .updatesFrequently])
        .accessibilityIdentifier("verdict")
    }
}

/// A team's players to pick from, and its FAAB.
private struct DealRosterPage: View {
    let team: TeamID
    let league: League
    let edit: @MainActor (EditDealArg) -> Void
    @Environment(AppModel.self) private var app

    var body: some View {
        if let deal = app.deal {
            Asked(league, about: .team(team), again: DraftKey(deal)) {
                try await league.ask(.dealRoster, DealRosterArg(team, in: deal))
            } content: { slice in
                ScrollView {
                    VStack(spacing: 0) {
                        if let most = slice.faab.n, most > 0 { Panel("FAAB") { money(deal, most: Int(most)) } }
                        Panel { Lines(slice.rows) { row(of: $0, in: deal, mine: slice.team.mine) } }
                    }
                }
                .navigationTitle(slice.team.name)
            }
            .background(Color.page)
            .navigationBarTitleDisplayMode(.inline)
        }
    }

    private func row(of row: DealRosterSlice.Row, in deal: DealArg, mine: Bool) -> some View {
        Button { edit(.toggle(row.player.id, in: deal)) } label: {
            HStack(spacing: 10) {
                IconImage(.check, size: 20).toned(.accent).opacity(row.inDeal ? 1 : 0)
                Face(player: row.player)
                VStack(alignment: .leading, spacing: 2) {
                    Text(row.player.name).textRole(.rowName)
                    HStack(spacing: 6) {
                        PosTag(row.player.pos)
                        if let injury = row.player.injury { Tag(injury, tone: row.player.out ? .neg : .warn) }
                        if !mine, !row.toYou.isNone { Text("\(row.toYou.text) for you").detailed() }
                    }
                }
                Spacer(minLength: 8)
                Text(row.perWeek.text).textRole(.rowFigure).lineLimit(1)
            }
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.row)
        .accessibilityLabel(Spoken.sentence([row.player.spoken, "\(row.perWeek.text) points a week", mine || row.toYou.isNone ? nil : "\(Spoken.figure(row.toYou.text)) for you"]))
        .accessibilityAddTraits(row.inDeal ? .isSelected : [])
        .accessibilityIdentifier("put \(row.player.id)")
        .sensoryFeedback(.toggle, trigger: row.inDeal)
    }

    private func money(_ deal: DealArg, most: Int) -> some View {
        let paid = deal.faab.first { $0.from == team }?.dollars ?? 0
        return Stepper(value: Binding { paid } set: { edit(.pay($0, from: team, in: deal)) }, in: 0...max(most, paid)) {
            Text(paid == 0 ? "None of $\(most)" : "$\(paid) of $\(most)").textRole(.rowName)
        }
        .frame(minHeight: 44)
    }
}

/// A deal, for asking again when it changes.
private struct DraftKey: Hashable {
    let teams: [TeamID]
    let moves: [String]

    init(_ deal: DealArg) {
        teams = deal.teams
        moves = deal.moves.map { "\($0.player) \($0.from) \($0.to)" } + deal.faab.map { "$\($0.dollars) \($0.from) \($0.to)" }
    }
}
