import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// The games left, to pick winners in and see what that makes of your odds. It opens with what it is for, and the odds under that
/// stay at the top while the games go by.
struct ScenariosPage: View {
    let league: League
    let arg: WhatIfArg
    @Environment(AppModel.self) private var app
    @State private var odds = LeagueWords.Odds.playoffs
    /// How often each game's worth has been worked out further.
    @State private var weighed = 0

    var body: some View {
        // `Asked` says why.
        let _ = odds
        Asked(league, about: .part(.standings), again: picks, after: weighed) {
            // What was up stays until these picks are played out.
            for try await _ in try await league.run(.whatIf(arg)) {}
            return try await league.ask(.whatIf, arg)
        } content: { slice in
            PullPage { await league.pulled() } content: {
                LazyVStack(spacing: 0, pinnedViews: .sectionHeaders) {
                    About(games: slice.games)
                    Section { page(slice) } header: { OddsCard(slice: slice, arg: arg) }
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .scrollEdgeEffectStyle(.soft, for: .top)
        .background(Ink.page)
        .navigationTitle("Playoff Scenarios")
        .navigationBarTitleDisplayMode(.inline)
        .task(id: "\(league.round) \(picks)") {
            // Each game's worth is a help, and the picks work without it.
            do { for try await _ in try await league.run(.levers(arg)) { weighed += 1 } } catch {}
        }
    }

    private var picks: String { ((arg.picks ?? []).map { "\($0.key)=\($0.winner)" }.sorted() + [(arg.luck ?? .normal).rawValue]).joined(separator: " ") }

    @ViewBuilder private func page(_ slice: WhatIfSlice) -> some View {
        PageHead {
            FilterRow {
                if slice.games.contains(where: \.mine) {
                    Menu {
                        Button("Win All Your Games") { app.whatIf = WhatIfWords.out(arg, slice.games, winning: true) }
                        Button("Lose All Your Games") { app.whatIf = WhatIfWords.out(arg, slice.games, winning: false) }
                    } label: {
                        MenuChip("Quick Picks")
                    }
                }
                Menu {
                    ForEach(Luck.allCases, id: \.self) { luck in
                        MenuOption(WhatIfWords.luck(luck), detail: WhatIfWords.key(luck), isOn: luck == self.luck) {
                            app.whatIf = WhatIfArg(picks: arg.picks, luck: luck)
                        }
                    }
                } label: {
                    MenuChip("Luck: \(WhatIfWords.luck(luck))", on: luck != .normal)
                }
                .accessibilityLabel("Luck")
                .accessibilityValue(WhatIfWords.luck(luck))
            }
        }
        let top = WhatIfWords.top(slice)
        if !top.isEmpty {
            GroupTitle("Biggest Games for You")
            ForEach(top, id: \.key) { GamePick(game: $0, arg: arg) }
        }
        Onward("Simulate the Season", detail: "With your picks", to: .season)
        Panel("All Teams") {
            OptionMenu("Odds", selection: $odds, options: LeagueWords.Odds.allCases.map { .init($0, $0.title) }, look: .words)
        } content: {
            Lines(WhatIfWords.rows(slice, odds)) { row in
                TeamLine(
                    team: row.line.team, detail: LeagueWords.detail(row.line.record, row.line.status),
                    said: ["\(Spoken.figure(row.figure.text)) \(odds.verb)", row.change.map { "\($0 > 0 ? "up" : "down") \(abs($0))" }]
                ) {
                    RowFigures(row.figure.text)
                    if let change = row.change { Change(points: change) }
                }
            }
        }
        ForEach(WhatIfWords.weeks(slice), id: \.title) { week in
            GroupTitle(week.title)
            ForEach(week.games, id: \.key) { GamePick(game: $0, arg: arg, titled: true) }
        }
    }

    private var luck: Luck { arg.luck ?? .normal }
}

/// Points of odds gained or lost.
private struct Change: View {
    let points: Int

    var body: some View { Text(WhatIfWords.change(points)).textRole(.smallFigure).toned(points > 0 ? .pos : .neg).lineLimit(1) }
}

/// What the page is for: a few of the games left, as whoever plays them, over what to do with them.
private struct About: View {
    let games: [WhatIfGame]

    var body: some View {
        Panel {
            VStack(spacing: 16) {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 14) {
                        if shown.count > 1 { pair(shown[1], 42) }
                        if let first = shown.first { pair(first, 58) }
                        if shown.count > 2 { pair(shown[2], 42) }
                    }
                    if let first = shown.first { pair(first, 58) }
                }
                .dynamicTypeSize(...DynamicTypeSize.large)
                .accessibilityHidden(true)
                VStack(spacing: 4) {
                    Text("Pick the Winners").textRole(.title).accessibilityAddTraits(.isHeader)
                    Text("Choose who wins the games left, and see what it does to your playoff odds.").textRole(.body).foregroundStyle(Ink.detail)
                }
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity)
        }
        .padding(.top, 4)
    }

    /// Yours first, and nobody twice.
    private var shown: [WhatIfGame] {
        var seen: Set<TeamID> = [], out: [WhatIfGame] = []
        for game in games.filter(\.mine) + games.filter({ !$0.mine }) where out.count < 3 && !seen.contains(game.a.id) && !seen.contains(game.b.id) {
            seen.formUnion([game.a.id, game.b.id])
            out.append(game)
        }
        return out
    }

    private func pair(_ game: WhatIfGame, _ size: CGFloat) -> some View {
        HStack(spacing: -size * 0.16) {
            Crest(team: game.a, size: size).rotationEffect(.degrees(-7))
            Crest(team: game.b, size: size).rotationEffect(.degrees(7))
        }
        .overlay {
            Text("vs").lettering(12).foregroundStyle(Ink.detail).frame(width: 26, height: 26).background(Ink.panel, in: .circle)
        }
    }
}

/// Your odds under the picks, with a way to start over. It stays while the games go under it, with the page behind it.
private struct OddsCard: View {
    let slice: WhatIfSlice
    let arg: WhatIfArg
    @Environment(AppModel.self) private var app

    var body: some View {
        let mine = WhatIfWords.rows(slice, .playoffs).first { $0.line.team.mine }
        VStack(spacing: 10) {
            Beside(spacing: 12) {
                odds(mine)
                if !WhatIfWords.untouched(arg) { Button("Reset") { app.whatIf = WhatIfArg() }.contentAction().transition(.opacity) }
            }
            // The button stands nearer the edge than the words and the bar do.
            .padding(.trailing, WhatIfWords.untouched(arg) ? 0 : -8)
            if let share = mine?.figure.n { Meter(share, of: 1, ink: .hero) }
        }
        .padding(.horizontal, Card.inset)
        .padding(.top, 12)
        .padding(.bottom, 18)
        .ground(.panel, in: RoundedRectangle(cornerRadius: Card.radius, style: .continuous))
        .onPage()
        .overPage()
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
        .motion(.settle, value: mine?.figure.text)
        .motion(.fade, value: WhatIfWords.untouched(arg))
        .feels(.tick, WhatIfWords.count(arg))
    }

    private func odds(_ mine: WhatIfWords.Row?) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 0) {
                Text(mine == nil ? "Results" : "Your playoff odds").textRole(.label)
                Text(WhatIfWords.count(arg)).detailed().morphs(WhatIfWords.count(arg))
            }
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            if let mine {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    if let change = mine.change { Change(points: change) }
                    Text(mine.figure.text).textRole(.large).contentTransition(.numericText())
                }
                .fixedSize()
            }
        }
        .frame(minHeight: 44)
        .foregroundStyle(Ink.words)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Spoken.sentence([
            mine.map { "\(Spoken.figure($0.figure.text)) to make the playoffs" }, mine?.change.map { "\($0 > 0 ? "up" : "down") \(abs($0))" }, WhatIfWords.count(arg),
        ]))
        .accessibilityAddTraits([.isStaticText, .updatesFrequently])
        .accessibilityIdentifier("what if")
    }
}

/// A game left as its two results, side by side: a team to win it, and your odds if it does. A tap has it go that way, and another
/// leaves it open again. Under them is how likely each is.
private struct GamePick: View {
    let game: WhatIfGame
    let arg: WhatIfArg
    /// Under a title of its own that says when it is.
    var titled = false
    @Environment(AppModel.self) private var app
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        let winner = WhatIfWords.picked(arg, game.key), stacked = size.isAccessibilitySize
        // Yours is first, as it is wherever two teams face.
        let ways = game.b.mine ? [Way(game.b, game.a, game.pB, game.ifB, game.ifA), Way(game.a, game.b, game.pA, game.ifA, game.ifB)]
            : [Way(game.a, game.b, game.pA, game.ifA, game.ifB), Way(game.b, game.a, game.pB, game.ifB, game.ifA)]
        VStack(spacing: 10) {
            if let when = WhatIfWords.when(game, titled: titled) {
                Text(when).detailed().frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 14).padding(.top, 6)
            }
            let layout = stacked ? AnyLayout(VStackLayout(spacing: Card.seam)) : AnyLayout(HStackLayout(spacing: Card.seam))
            layout {
                tile(ways[0], winner, trails: false)
                tile(ways[1], winner, trails: !stacked)
            }
            .fixedSize(horizontal: false, vertical: true)
            OddsLine(
                ways[0].chance.text, ways[1].chance.text, ways[0].chance.n, mine: game.mine ? .first : nil, teams: (ways[0].team.id.rawValue, ways[1].team.id.rawValue), small: true
            )
            .padding(.horizontal, 14)
            .padding(.bottom, 4)
            .accessibilityHidden(true)
        }
        .padding(8)
        .ground(.panel, in: RoundedRectangle(cornerRadius: 32, style: .continuous))
        .onPage()
        .motion(.fade, value: winner)
        .feels(.tick, winner)
    }

    /// One result: who wins and over whom, how likely that is, and what it and the other make your odds.
    private struct Way {
        let (team, other): (TeamRef, TeamRef)
        let chance: Slices.Figure
        let (yours, without): (Slices.Figure?, Slices.Figure?)

        init(_ team: TeamRef, _ other: TeamRef, _ chance: Slices.Figure, _ yours: Slices.Figure?, _ without: Slices.Figure?) {
            (self.team, self.other, self.chance, self.yours, self.without) = (team, other, chance, yours, without)
        }

        /// Whether you are better off with this than with the other. Not by a difference nobody could see.
        var tone: Tone {
            guard let yours, let without, yours.text != without.text, let a = yours.n, let b = without.n else { return .neutral }
            return a > b ? .pos : .neg
        }
    }

    private func tile(_ way: Way, _ winner: TeamID?, trails: Bool) -> some View {
        let on = winner == way.team.id
        return Button {
            app.whatIf = WhatIfWords.toggled(arg, game.key, winner: way.team.id)
        } label: {
            ResultTile(team: way.team, yours: way.yours, tone: way.tone, call: winner == nil ? .open : on ? .wins : .loses, trails: trails)
        }
        .buttonStyle(.tile)
        .accessibilityLabel(
            Spoken.sentence([
                "\(way.team.name) beats \(way.other.name)", "week \(game.week)", "\(Spoken.figure(way.chance.text)) likely",
                winner == nil ? way.yours.map { "puts you at \(Spoken.figure($0.text))" } : nil,
            ])
        )
        .accessibilityAddTraits(on ? .isSelected : [])
        .accessibilityIdentifier("pick \(game.key) \(way.team.id)")
    }
}

/// A team to win a game, in the colour of a button. Picked, it is solid with a check, and the other steps back.
private struct ResultTile: View {
    enum Call { case open, wins, loses }
    let team: TeamRef
    let yours: Slices.Figure?
    let tone: Tone
    let call: Call
    let trails: Bool
    @Environment(\.colorSchemeContrast) private var contrast
    @Environment(\.dynamicTypeSize) private var size
    @ScaledMetric(relativeTo: .footnote) private var names = 36.0

    var body: some View {
        // Round at its own end, and nearly square where the two meet.
        let (start, end): (CGFloat, CGFloat) = size.isAccessibilitySize ? (24, 24) : trails ? (8, 24) : (24, 8)
        let shape = UnevenRoundedRectangle(topLeadingRadius: start, bottomLeadingRadius: start, bottomTrailingRadius: end, topTrailingRadius: end, style: .continuous)
        switch call {
        case .open: words.background(Ink.accentFill, in: shape).overlay { if contrast == .increased { shape.strokeBorder(Ink.words, lineWidth: 1) } }
        case .wins: words.ground(.hero, in: shape)
        case .loses: words.foregroundStyle(Ink.detail).ground(.box, in: shape)
        }
    }

    private var words: some View {
        VStack(alignment: trails ? .trailing : .leading, spacing: 0) {
            HStack(spacing: 8) {
                if !trails { crest }
                // As tall for a long name as for a short one, so that the two figures stand level.
                Text(team.name).textRole(.label).lineLimit(size.isAccessibilitySize ? nil : 2).minimumScaleFactor(0.85).truncationMode(.middle)
                    .frame(minHeight: size.isAccessibilitySize ? nil : names)
                if trails { crest }
            }
            .padding(.bottom, 8)
            Text(call == .open ? team.mine ? "If you win" : "If they win" : "Picked to").textRole(.detail)
            HStack(alignment: .firstTextBaseline, spacing: 5) {
                switch call {
                case .open:
                    if tone != .neutral { Caret(up: tone == .pos) }
                    Text(yours?.text ?? "–").contentTransition(.numericText())
                case .wins: Text("Win")
                case .loses: Text("Lose")
                }
            }
            .textRole(.large)
            .toned(call == .open ? tone : .neutral, neutral: call == .loses ? .detail : .words)
        }
        .multilineTextAlignment(trails ? .trailing : .leading)
        .padding(14)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: trails ? .topTrailing : .topLeading)
        .overlay(alignment: trails ? .bottomLeading : .bottomTrailing) { if call == .wins { IconImage(.helps, size: 26).padding(14) } }
        .contentShape(Rectangle())
    }

    private var crest: some View { Crest(team: team, size: 30).opacity(call == .loses ? 0.5 : 1) }
}
