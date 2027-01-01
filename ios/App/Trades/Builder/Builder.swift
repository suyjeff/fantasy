import Design
import Engine
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Makes a change to the trade as it is when its turn comes, which can be later than what the button that asked was drawn from.
private typealias Edit = @MainActor (@escaping (DealArg) -> EditDealArg) -> Void

/// A trade put together by hand: a card for each team and whom it sends, with what it comes to always in view. Closing it
/// puts it over the tab bar; only Discard throws it away, and that can be taken back.
struct Builder: View {
    let app: AppModel
    let league: League
    @State private var path: [TeamID] = []
    @State private var teams: [TeamRef] = []
    @State private var trouble: String?
    @State private var isSharing = false
    /// The last change asked for, which the next one waits for.
    @State private var editing: Task<Void, Never>?
    /// Goes up once the trade's effect on the playoffs is in, to ask again.
    @State private var played = 0
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        // `Asked` says why.
        let _ = (teams, trouble)
        NavigationStack(path: $path) {
            Group {
                if let deal = app.deal {
                    Asked(league, about: .tab(.trades), again: DraftKey(deal), after: played) {
                        try await league.ask(.deal, PriceArg(deal))
                    } content: { slice in
                        page(slice).safeAreaBar(edge: .bottom, spacing: 0) { Verdict(slice: slice) }
                    }
                    .task(id: [AnyHashable(league.round), AnyHashable(DraftKey(deal))]) {
                        guard !deal.terms.isEmpty else { return }
                        do {
                            // Not for each of several quick taps.
                            try await Task.sleep(for: .milliseconds(300))
                            for try await _ in try await league.run(.leverage(DealsArg([deal]))) { played += 1 }
                        } catch {
                            // The trade stands without it.
                            AppLog.problem("A trade's playoff odds weren't worked out", error)
                        }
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
                ToolbarItem(placement: .topBarLeading) { Button { dismiss() } label: { Label("Close", icon: .close) }.tint(.primary) }
                ToolbarItem(placement: .topBarTrailing) { Button(role: .destructive) { app.discard() } label: { Label("Discard", icon: .trash) }.tint(Ink.down.color(in: app.theme)) }
            }
        }
        .sheet(isPresented: $isSharing) {
            if let deal = app.deal {
                NavigationStack {
                    ShareTrade(deal: deal, about: .share(""), league: league)
                        .navigationBarTitleDisplayMode(.inline)
                        .toolbar { ToolbarItem(placement: .topBarLeading) { Button { isSharing = false } label: { Label("Close", icon: .close) }.tint(.primary) } }
                }
                .environment(app)
                .environment(TraySize())
            }
        }
        .environment(app)
        // A link can put another trade here, with nobody on it from the roster that is up.
        .onChange(of: app.deal?.teams) { _, teams in if !path.allSatisfy({ teams?.contains($0) == true }) { path = [] } }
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
                            Button { edit { .add(team.id, in: $0) } } label: {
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
                            Menu { ForEach(free, id: \.id) { team in Button(team.name) { edit { .add(team.id, in: $0) } } } } label: { MenuChip("Add a Team") }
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

    /// The rules of what goes where are the engine's. One at a time, each on what the last one made.
    private func edit(_ change: @escaping (DealArg) -> EditDealArg) {
        let before = editing
        editing = Task {
            await before?.value
            guard let deal = app.deal else { return }
            do {
                let new = try await league.ask(.editDeal, change(deal)).deal
                // Discarded meanwhile, or another was opened.
                guard app.deal == deal else { return }
                app.edit(new)
                trouble = nil
            } catch is CancellationError {
            } catch {
                trouble = error.said(or: "That didn’t work. Try again.")
                Feel.error.play()
            }
        }
    }
}

/// One team's side: whom it sends, and the way to its roster.
private struct SidePanel: View {
    let team: TeamRef
    let slice: DealSlice
    let teams: [TeamRef]
    let edit: Edit
    let pick: () -> Void

    var body: some View {
        let sends = slice.sides.first { $0.team.id == team.id }?.sends ?? []
        Panel {
            head.padding(.bottom, 8)
            Lines(sends) { row($0) }
            if let paid = slice.deal.faab.first(where: { $0.from == team.id }), paid.dollars > 0 {
                FigureRow(isMany ? "FAAB to \(name(paid.to))" : "FAAB", "$\(paid.dollars)")
            }
            Button(sends.isEmpty ? "Choose Players" : "Change Players", action: pick).contentAction(wide: true).flatActions()
                .accessibilityLabel("Choose players from \(team.mine ? "your team" : team.name)")
                .accessibilityIdentifier("roster \(team.id)")
                .padding(.top, 8)
        }
    }

    private var isMany: Bool { slice.deal.teams.count > 2 }
    private func name(_ id: TeamID) -> String { teams.first { $0.id == id }?.name ?? "" }

    private var head: some View {
        HStack(spacing: 10) {
            Crest(team: team, size: 32)
            Text(team.mine ? "You Send" : "\(team.name) Sends").textRole(.title).lineLimit(2).accessibilityAddTraits(.isHeader)
            Spacer(minLength: 8)
            if !team.mine {
                Button { edit { .drop(team.id, in: $0) } } label: { Cross() }
                    .buttonStyle(.tile)
                    .accessibilityLabel("Remove \(team.name)")
                    .padding(-9)
            }
        }
    }

    @ViewBuilder private func row(_ sent: DealPlayer) -> some View {
        if isMany {
            ListRow(sent.player.full) { Face(player: sent.player) } detail: { destination(sent) } figures: { ScoreText(sent.perWeek.text, .projected) }
        } else {
            ListRow(sent.player.full, detail: facts(sent.player.pos, sent.player.nfl)) { Face(player: sent.player) } figures: {
                ScoreText(sent.perWeek.text, .projected)
            }
            .said(Spoken.sentence([sent.player.spoken, sent.perWeek.isNone ? nil : "\(sent.perWeek.text) points a week"]))
        }
    }

    /// Which of the others he goes to.
    private func destination(_ sent: DealPlayer) -> some View {
        Menu {
            ForEach(slice.deal.teams.filter { $0 != team.id }, id: \.self) { id in
                Button(name(id)) { edit { .send(sent.player.id, to: id, in: $0) } }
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
        ViewThatFits(in: .horizontal) {
            // In one line where it goes.
            HStack(spacing: 12) {
                lead(problems).fixedSize()
                Spacer(minLength: 0)
                gained
                likely
            }
            .lineLimit(1)
            Beside(spacing: 10) {
                lead(problems).frame(maxWidth: .infinity, alignment: .leading)
                VStack(alignment: size.isAccessibilitySize ? .leading : .trailing, spacing: 4) {
                    gained
                    likely
                }
            }
        }
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
        .padding(.leading, 16)
        .padding(.trailing, 18)
        .padding(.vertical, 12)
        .frame(minHeight: 60)
        .glassBar()
        .padding(.horizontal, Card.margin)
        .padding(.bottom, 8)
        .motion(.settle, value: slice.net.text)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Spoken.sentence(TradeWords.verdict(slice).map(Spoken.figure) + [problems == 0 ? nil : problems == 1 ? "1 problem" : "\(problems) problems"]))
        .accessibilityAddTraits([.isStaticText, .updatesFrequently])
        .accessibilityIdentifier("verdict")
    }

    private func lead(_ problems: Int) -> some View {
        HStack(spacing: 10) {
            if slice.active {
                IconImage(problems > 0 ? .alert : slice.sign, size: 28).toned(problems > 0 ? .warn : gain, neutral: .detail).contentTransition(.opacity)
            } else {
                IconImage(.trades, size: 24).foregroundStyle(Ink.detail)
            }
            VStack(alignment: .leading, spacing: 1) {
                Text(!slice.active ? TradeWords.start(slice) : slice.unpriced ? "No games left this season" : slice.word)
                    .textRole(.label)
                if problems > 0 {
                    Text(problems == 1 ? "1 problem" : "\(problems) problems").textRole(.detail).toned(.warn)
                } else if let yours = slice.yours {
                    Text("\(yours.text) with your projections").detailed()
                }
            }
            .fixedSize(horizontal: false, vertical: true)
        }
    }
    @ViewBuilder private var gained: some View { if slice.active, !slice.net.isNone { WithUnit(slice.net.text, "pts/wk", tone: gain) } }
    @ViewBuilder private var likely: some View { if slice.active, let odds = slice.odds { Pill(odds) } }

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
    let edit: Edit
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
        return Button { edit { .toggle(row.player.id, in: $0) } } label: {
            HStack(spacing: 12) {
                CheckMark(isOn: row.inDeal)
                ListRow(row.player.full, detail: facts(row.player.pos, toYou.map { "\($0) for you" })) { Face(player: row.player) } figures: {
                    ScoreText(row.perWeek.text, .projected)
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.row)
        .accessibilityLabel(Spoken.sentence([row.player.spoken, row.perWeek.isNone ? nil : "\(row.perWeek.text) points a week", toYou.map { "\(Spoken.figure($0)) for you" }]))
        .accessibilityAddTraits(row.inDeal ? .isSelected : [])
        .accessibilityIdentifier("put \(row.player.id)")
        .feels(.toggle, row.inDeal)
    }

    private func money(_ deal: DealArg, most: Int) -> some View {
        func paid(_ deal: DealArg) -> Int { deal.faab.first { $0.from == team }?.dollars ?? 0 }
        let most = max(most, paid(deal))
        return MoneyField(paid: paid(deal), most: most) { dollars in
            edit { .pay(dollars, from: team, in: $0) }
        } step: { more in
            edit { .pay(min(most, max(0, paid($0) + more)), from: team, in: $0) }
        }
    }
}

/// Dollars to send: typed, or a dollar at a time.
private struct MoneyField: View {
    let paid: Int
    let most: Int
    let pay: (Int) -> Void
    /// So many more, or fewer.
    let step: (Int) -> Void
    /// What is being typed, until it is done.
    @State private var typed: String?
    @FocusState private var isTyping: Bool

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 16, style: .continuous)
        HStack(spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: 2) {
                Text("$").foregroundStyle(Ink.detail)
                TextField("FAAB to send", text: Binding { typed ?? "\(paid)" } set: { typed = String($0.filter(\.isNumber).prefix(5)) }, prompt: Text("0"))
                    .keyboardType(.numberPad)
                    .focused($isTyping)
                    .fixedSize()
                    .accessibilityIdentifier("faab")
                Text("of $\(most)").detailed().padding(.leading, 6).accessibilityHidden(true)
            }
            .textRole(.figure)
            .lineLimit(1)
            .padding(.leading, 16)
            .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
            .contentShape(Rectangle())
            .onTapGesture { isTyping = true }
            stepper(.less, "Send a dollar less", by: -1)
            stepper(.add, "Send a dollar more", by: 1)
        }
        .padding(.trailing, 4)
        .ground(.box, in: shape)
        .overlay { if isTyping { shape.strokeBorder(Ink.accent, lineWidth: 2) } }
        .padding(.vertical, 4)
        .onChange(of: isTyping) { if isTyping { typed = paid == 0 ? "" : "\(paid)" } else { settle() } }
        .onDisappear(perform: settle)
        // The number pad has no key that ends it.
        .toolbar {
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button("Done") { isTyping = false }
            }
        }
    }

    /// From what is typed, when something is.
    private func stepper(_ icon: Icon, _ said: String, by dollars: Int) -> some View {
        let now = typed.map { min(most, Int($0) ?? 0) } ?? paid
        let isOver = !(0...most).contains(now + dollars)
        return Button {
            if typed != nil { typed = "\(now + dollars)" } else { step(dollars) }
        } label: {
            IconImage(icon, size: 20).foregroundStyle(Ink.words.opacity(isOver ? 0.3 : 1)).frame(width: 44, height: 48).contentShape(Rectangle())
        }
        .buttonStyle(.tile)
        .buttonRepeatBehavior(.enabled)
        .disabled(isOver)
        .accessibilityLabel(said)
    }

    private func settle() {
        guard let typed else { return }
        self.typed = nil
        let new = min(most, Int(typed) ?? 0)
        if new != paid { pay(new) }
    }
}

/// A deal, for asking again when it changes.
struct DraftKey: Hashable {
    let teams: [TeamID]
    let moves: [String]

    init(_ deal: DealArg) {
        teams = deal.teams
        moves = deal.moves.map { "\($0.player) \($0.from) \($0.to)" } + deal.faab.map { "$\($0.dollars) \($0.from) \($0.to)" }
    }
}
