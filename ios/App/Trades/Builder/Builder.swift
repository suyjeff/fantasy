import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// A trade put together by hand: a card for each team and whom it sends, with what it comes to always in view. Swiping it down
/// puts it over the tab bar; only Discard throws it away, and that can be taken back.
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
                        page(slice).safeAreaBar(edge: .bottom, spacing: 0) { Verdict(slice: slice) }
                    }
                } else {
                    EmptyState("No Trade Started", icon: .trades, detail: "Close this and tap Build a Trade.")
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Ink.page)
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
                if let trouble { Banner(trouble, icon: .alert, urgent: true).onPage() }
                if slice.deal.teams.count == 1 {
                    Panel("Trade With") {
                        Lines(free) { team in
                            Button { edit(.add(team.id, in: slice.deal)) } label: {
                                ListRow(team.name, detail: team.owner) { Crest(team: team) } figures: {}.contentShape(Rectangle())
                            }
                            .buttonStyle(.row)
                            .accessibilityLabel(Spoken.sentence([team.name, team.owner]))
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
                        PageHead {
                            Menu { ForEach(free, id: \.id) { team in Button(team.name) { edit(.add(team.id, in: slice.deal)) } } } label: { MenuChip("Add a Team") }
                        }
                    }
                    if let mine = slice.sides.first(where: { $0.team.mine }) {
                        if !mine.problems.isEmpty { Panel("Problems") { Reasons(mine.problems.map { Reason($0, .warn) }) } }
                        Drops(title: "You Drop", players: mine.cuts)
                    }
                    if slice.active { WhatChanges(slice: slice) }
                    ForEach(slice.sides.filter { !$0.team.mine }, id: \.team.id) { TheirOdds(side: $0, named: slice.sides.count > 2) }
                    GradePanel(slice: slice, league: league)
                    if slice.active {
                        ActionRow {
                            Button { isSharing = true } label: { Label("Share", icon: .share).fixedSize() }.contentAction(wide: true)
                            CompareButton(deal: slice.deal)
                        }
                    }
                }
            }
        }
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

/// One team's side: whom it sends, and the way to its roster. Taking somebody out is behind Edit.
private struct SidePanel: View {
    let team: TeamRef
    let slice: DealSlice
    let teams: [TeamRef]
    let edit: @MainActor (EditDealArg) -> Void
    let pick: () -> Void
    @State private var isEditing = false

    var body: some View {
        let sends = slice.sides.first { $0.team.id == team.id }?.sends ?? []
        // With nobody left to take out, there is nothing to be done with it.
        let editing = isEditing && (!sends.isEmpty || !team.mine)
        Panel {
            head(canEdit: !sends.isEmpty || !team.mine, editing).padding(.bottom, 8)
            Lines(sends) { row($0, editing) }
            if let paid = slice.deal.faab.first(where: { $0.from == team.id }), paid.dollars > 0 {
                FigureRow(isMany ? "FAAB to \(name(paid.to))" : "FAAB", "$\(paid.dollars)")
            }
            Beside(spacing: 8) {
                if editing, !team.mine { Button("Remove Team", role: .destructive) { edit(.drop(team.id, in: slice.deal)) }.contentAction().accessibilityLabel("Remove \(team.name)") }
                Button(sends.isEmpty ? "Choose Players" : "Change Players", action: pick).contentAction(wide: true)
                    .accessibilityLabel("Choose players from \(team.mine ? "your team" : team.name)")
                    .accessibilityIdentifier("roster \(team.id)")
            }
            .padding(.top, 8)
        }
        .motion(.settle, value: editing)
    }

    private var isMany: Bool { slice.deal.teams.count > 2 }
    private func name(_ id: TeamID) -> String { teams.first { $0.id == id }?.name ?? "" }

    private func head(canEdit: Bool, _ editing: Bool) -> some View {
        HStack(spacing: 10) {
            Crest(team: team, size: 32)
            Text(team.mine ? "You Send" : "\(team.name) Sends").textRole(.title).lineLimit(2).accessibilityAddTraits(.isHeader)
            Spacer(minLength: 8)
            if canEdit {
                Button { isEditing.toggle() } label: {
                    // As tall as a finger, in a row no taller than the crest.
                    Text(editing ? "Done" : "Edit").textRole(.button).foregroundStyle(Ink.accent).fixedSize()
                        .padding(.horizontal, 12).padding(.vertical, 12).contentShape(Rectangle())
                }
                .buttonStyle(.tile)
                .accessibilityLabel(editing ? "Done" : "Edit \(team.mine ? "your side" : team.name)")
                .padding(-12)
            }
        }
    }

    private func row(_ sent: DealPlayer, _ editing: Bool) -> some View {
        HStack(spacing: 4) {
            if editing {
                Button { edit(.toggle(sent.player.id, in: slice.deal)) } label: { Cross() }
                    .buttonStyle(.tile)
                    .accessibilityLabel("Remove \(sent.player.name)")
                    .padding(.leading, -9)
                    .transition(.opacity)
            }
            if isMany {
                ListRow(sent.player.name) { Face(player: sent.player) } detail: { destination(sent) } figures: { ScoreText(sent.perWeek.text, .projected) }
            } else {
                ListRow(sent.player.name, detail: [sent.player.pos, sent.player.nfl].compactMap { $0 }.joined(separator: ", ")) { Face(player: sent.player) } figures: {
                    ScoreText(sent.perWeek.text, .projected)
                }
                .said(Spoken.sentence([sent.player.spoken, sent.perWeek.isNone ? nil : "\(sent.perWeek.text) points a week"]))
            }
        }
    }

    /// Which of the others he goes to.
    private func destination(_ sent: DealPlayer) -> some View {
        Menu {
            ForEach(slice.deal.teams.filter { $0 != team.id }, id: \.self) { id in
                Button(name(id)) { edit(.send(sent.player.id, to: id, in: slice.deal)) }
            }
        } label: {
            MenuWords("To \(name(sent.to))")
        }
        .menuInLine()
        .accessibilityLabel("\(sent.player.name) goes to")
        .accessibilityValue(name(sent.to))
    }
}

/// What it comes to, always in view: a sign and the words for it, your gain, and how likely they are to accept.
private struct Verdict: View {
    let slice: DealSlice
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        let problems = slice.sides.reduce(0) { $0 + $1.problems.count }
        Beside(spacing: 10) {
            HStack(spacing: 10) {
                if slice.active {
                    IconImage(problems > 0 ? .alert : slice.sign, size: 28).toned(problems > 0 ? .warn : gain, neutral: .detail).contentTransition(.opacity)
                } else {
                    IconImage(.trades, size: 24).foregroundStyle(Ink.detail)
                }
                VStack(alignment: .leading, spacing: 1) {
                    Text(!slice.active ? TradeWords.start(slice) : slice.unpriced ? "No games left to project" : slice.word)
                        .textRole(.compact, weight: .semibold)
                    if problems > 0 {
                        Text(problems == 1 ? "1 problem" : "\(problems) problems").textRole(.detail).toned(.warn)
                    } else if let yours = slice.yours {
                        Text("\(yours.text) with your projections").detailed()
                    }
                }
                .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if slice.active {
                VStack(alignment: size.isAccessibilitySize ? .leading : .trailing, spacing: 4) {
                    if !slice.net.isNone { WithUnit(slice.net.text, "pts/wk", role: .lead, tone: gain) }
                    if let odds = slice.odds { Pill(odds) }
                }
            }
        }
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
        .padding(.leading, 16)
        .padding(.trailing, 18)
        .padding(.vertical, 12)
        .frame(minHeight: 60)
        .glassEffect(.regular, in: .rect(cornerRadius: 28, style: .continuous))
        .padding(.horizontal, Card.margin)
        .padding(.bottom, 8)
        .motion(.settle, value: slice.net.text)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Spoken.sentence(TradeWords.verdict(slice).map(Spoken.figure) + [problems == 0 ? nil : problems == 1 ? "1 problem" : "\(problems) problems"]))
        .accessibilityAddTraits([.isStaticText, .updatesFrequently])
        .accessibilityIdentifier("verdict")
    }

    private var gain: Tone {
        switch slice.sign {
        case .helps: .pos
        case .hurts: .neg
        default: .neutral
        }
    }
}

/// A team's players to choose from, and its FAAB.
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
                        Panel("Players") { Text("pts/wk").accessibilityHidden(true) } content: { Lines(slice.rows) { row(of: $0, in: deal, mine: slice.team.mine) } }
                    }
                }
                .navigationTitle(slice.team.mine ? "Your Team" : slice.team.name)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Ink.page)
            .navigationBarTitleDisplayMode(.inline)
        }
    }

    private func row(of row: DealRosterSlice.Row, in deal: DealArg, mine: Bool) -> some View {
        let toYou = mine || row.toYou.isNone ? nil : row.toYou.text
        return Button { edit(.toggle(row.player.id, in: deal)) } label: {
            HStack(spacing: 12) {
                Chosen(isOn: row.inDeal)
                ListRow(row.player.name, detail: Spoken.sentence([row.player.pos, toYou.map { "\($0) for you" }])) { Face(player: row.player) } figures: {
                    ScoreText(row.perWeek.text, .projected)
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.row)
        .accessibilityLabel(Spoken.sentence([row.player.spoken, row.perWeek.isNone ? nil : "\(row.perWeek.text) points a week", toYou.map { "\(Spoken.figure($0)) for you" }]))
        .accessibilityAddTraits(row.inDeal ? .isSelected : [])
        .accessibilityIdentifier("put \(row.player.id)")
        .sensoryFeedback(.toggle, trigger: row.inDeal)
    }

    private func money(_ deal: DealArg, most: Int) -> some View {
        let paid = deal.faab.first { $0.from == team }?.dollars ?? 0
        return Stepper(value: Binding { paid } set: { edit(.pay($0, from: team, in: deal)) }, in: 0...max(most, paid)) {
            Text("$\(paid) of $\(most)").textRole(.name)
        }
        .frame(minHeight: 44)
    }
}

/// Whether somebody is in the trade: a tick on your colour, or an empty ring.
private struct Chosen: View {
    let isOn: Bool

    var body: some View {
        ZStack {
            if isOn {
                Circle().fill(Ink.hero)
                IconImage(.check, size: 15).foregroundStyle(Ink.onHero)
            } else {
                Circle().strokeBorder(Ink.detail.opacity(0.6), lineWidth: 1.5)
            }
        }
        .frame(width: 24, height: 24)
        .dynamicTypeSize(...DynamicTypeSize.large)
        .accessibilityHidden(true)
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
