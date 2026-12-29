import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// The games left, to pick winners in and see what that makes of your odds. It opens with what it is for, and the odds under that
/// stay at the top while the games go by, with what bears on all of them: how many are picked, and luck.
struct ScenariosPage: View {
    let league: League
    let arg: WhatIfArg
    @Environment(AppModel.self) private var app
    @State private var odds = LeagueWords.Odds.playoffs
    /// How often each game's worth has been worked out further.
    @State private var weighed = 0
    /// Whose games besides yours are up. The first with any, until one is chosen.
    @State private var week: Int?
    /// All of yours, where there are more than a few.
    @State private var showsAll = false

    var body: some View {
        // `Asked` says why.
        let _ = (odds, week, showsAll)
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

    /// Your games as cards, which can all be won or lost at once, and then everyone else's, a week at a time. What a menu or a
    /// button changes is the section it is in.
    @ViewBuilder private func page(_ slice: WhatIfSlice) -> some View {
        let mine = WhatIfWords.mine(slice), others = WhatIfWords.others(slice)
        if !mine.isEmpty {
            GroupTitle("Your Games") {
                HStack(spacing: 6) {
                    all("Win All", said: "Win All Your Games") { WhatIfWords.out(arg, slice.games, winning: true) }
                    all("Lose All", said: "Lose All Your Games") { WhatIfWords.out(arg, slice.games, winning: false) }
                }
            }
            ForEach(showsAll ? mine : Array(mine.prefix(3)), id: \.key) { GamePick(game: $0, arg: arg) }
            if !showsAll, mine.count > 3 {
                Button("Show All \(mine.count) Games") { showsAll = true }.contentAction(wide: true).onPage()
            }
        }
        if let shown = others.first(where: { $0.week == week }) ?? others.first {
            OtherGames(shown: shown, weeks: others, arg: arg, week: $week, isOnlyKind: mine.isEmpty)
        }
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
        Onward("Simulate the Season", detail: "With your picks", to: .season)
    }

    private func all(_ title: String, said: String, _ picked: @escaping () -> WhatIfArg) -> some View {
        Button(title) { app.whatIf = picked() }.smallAction().accessibilityLabel(said)
    }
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
                    HStack(spacing: 26) {
                        if shown.count > 1 { pair(shown[1]) }
                        if let first = shown.first { main(first) }
                        if shown.count > 2 { pair(shown[2]) }
                    }
                    if let first = shown.first { main(first) }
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

    /// Yours, with the winner picked. Nothing stands on anybody's letters.
    private func main(_ game: WhatIfGame) -> some View {
        let (first, second) = game.b.mine ? (game.b, game.a) : (game.a, game.b)
        return HStack(spacing: 7) {
            Crest(team: first, size: 54).rotationEffect(.degrees(-6))
                .overlay(alignment: .bottomLeading) {
                    IconImage(.helps, size: 22).foregroundStyle(Ink.accent)
                        .background { Circle().fill(Ink.panel).padding(-2) }
                        .offset(x: -8, y: 7)
                }
            Text("vs").lettering(12).foregroundStyle(Ink.detail).frame(width: 24, height: 24).background(Ink.box, in: .circle)
            Crest(team: second, size: 54).rotationEffect(.degrees(6))
        }
        .padding(.vertical, 4)
    }

    private func pair(_ game: WhatIfGame) -> some View {
        HStack(spacing: 3) {
            Crest(team: game.a, size: 30).rotationEffect(.degrees(-6))
            Crest(team: game.b, size: 30).rotationEffect(.degrees(6))
        }
    }
}

/// Your odds under the picks, and what they are worked out from: the results picked, which can all be cleared, and how much luck
/// there is. It stays while the games go under it, with the page behind it.
private struct OddsCard: View {
    let slice: WhatIfSlice
    let arg: WhatIfArg
    @Environment(AppModel.self) private var app

    var body: some View {
        let mine = WhatIfWords.rows(slice, .playoffs).first { $0.line.team.mine }
        VStack(spacing: 8) {
            odds(mine)
            if let share = mine?.figure.n { Meter(share, of: 1, ink: .hero) }
            Beside(spacing: 12) {
                HStack(spacing: 0) {
                    Text(count).textRole(.detail).foregroundStyle(Ink.detail).morphs(count).accessibilityHidden(true)
                    if !(arg.picks ?? []).isEmpty {
                        Button { app.whatIf = WhatIfArg(luck: arg.luck) } label: {
                            Text("Clear").textRole(.label).foregroundStyle(Ink.accent).padding(.horizontal, 10).frame(minHeight: 44).contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Clear Picks")
                        .transition(.opacity)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                OptionMenu(
                    "Luck", selection: Binding { arg.luck ?? .normal } set: { app.whatIf = WhatIfArg(picks: arg.picks, luck: $0) },
                    options: Luck.allCases.map { .init($0, "\(WhatIfWords.luck($0)) Luck", detail: WhatIfWords.key($0)) }, look: .words)
            }
            // A line no taller than its words, with buttons as tall as a finger.
            .frame(minHeight: 20)
            .padding(.vertical, (arg.picks ?? []).isEmpty ? 0 : -12)
        }
        .padding(.horizontal, Card.inset)
        .padding(.top, 14)
        .padding(.bottom, 16)
        .ground(.panel, in: RoundedRectangle(cornerRadius: Card.radius, style: .continuous))
        .onPage()
        .overPage()
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
        .motion(.settle, value: mine?.figure.text)
        .motion(.fade, value: (arg.picks ?? []).isEmpty)
        .feels(.tick, WhatIfWords.count(arg))
    }

    private var count: String { WhatIfWords.count(arg) }

    private func odds(_ mine: WhatIfWords.Row?) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            Text(mine == nil ? "Your Picks" : "Your Playoff Odds").textRole(.title).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
            if let mine {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    if let change = mine.change { Change(points: change) }
                    Text(mine.figure.text).textRole(.large).contentTransition(.numericText())
                }
                .fixedSize()
            }
        }
        .foregroundStyle(Ink.words)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Spoken.sentence([
            mine.map { "\(Spoken.figure($0.figure.text)) to make the playoffs" }, mine?.change.map { "\($0 > 0 ? "up" : "down") \(abs($0))" }, count,
        ]))
        .accessibilityAddTraits([.isStaticText, .updatesFrequently])
        .accessibilityIdentifier("what if")
    }
}

/// Everyone else's games of a week, on one card. Each still matters less than one of yours, and takes less room.
private struct OtherGames: View {
    let shown: WhatIfWords.Week
    let weeks: [WhatIfWords.Week]
    let arg: WhatIfArg
    @Binding var week: Int?
    /// None is yours, so they aren't the others.
    let isOnlyKind: Bool

    var body: some View {
        VStack(spacing: 14) {
            CardHead(isOnlyKind ? "Games" : "Other Games") {
                if weeks.count > 1 {
                    OptionMenu(
                        "Week", selection: Binding { shown.week } set: { week = $0 },
                        options: weeks.map { .init($0.week, "Week \($0.week)", detail: WhatIfWords.picked(arg, in: $0)) }, look: .words)
                } else {
                    Text("Week \(shown.week)")
                }
            }
            .padding(.horizontal, 14)
            VStack(spacing: Card.seam) {
                ForEach(shown.games, id: \.key) { ResultTiles(game: $0, arg: arg, isSmall: true, isLast: $0.key == shown.games.last?.key) }
            }
        }
        .padding(.horizontal, 8)
        .padding(.top, 20)
        .padding(.bottom, 8)
        .ground(.panel, in: RoundedRectangle(cornerRadius: 32, style: .continuous))
        .onPage()
    }
}

/// One of your games, in its week: its two results, and how likely each is.
private struct GamePick: View {
    let game: WhatIfGame
    let arg: WhatIfArg

    var body: some View {
        let (first, second) = game.b.mine ? (game.pB, game.pA) : (game.pA, game.pB), ids = game.b.mine ? (game.b.id, game.a.id) : (game.a.id, game.b.id)
        VStack(spacing: 10) {
            Text("Week \(game.week)").detailed().frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 14).padding(.top, 6)
            ResultTiles(game: game, arg: arg)
            OddsLine(first.text, second.text, first.n, mine: .first, teams: (ids.0.rawValue, ids.1.rawValue), small: true)
                .padding(.horizontal, 14)
                .padding(.bottom, 4)
                .accessibilityHidden(true)
        }
        .padding(8)
        .ground(.panel, in: RoundedRectangle(cornerRadius: 32, style: .continuous))
        .onPage()
    }
}

/// A game left as its two results, side by side: a team to win it, and your odds if it does. A tap has it go that way, and another
/// leaves it open again.
private struct ResultTiles: View {
    let game: WhatIfGame
    let arg: WhatIfArg
    /// One of several on a card, where the last is at the card's bottom.
    var isSmall = false
    var isLast = false
    @Environment(AppModel.self) private var app
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        let winner = WhatIfWords.picked(arg, game.key), stacked = size.isAccessibilitySize
        // Yours is first, as it is wherever two teams face.
        let ways = game.b.mine ? [Way(game.b, game.a, game.pB, game.ifB, game.ifA), Way(game.a, game.b, game.pA, game.ifA, game.ifB)]
            : [Way(game.a, game.b, game.pA, game.ifA, game.ifB), Way(game.b, game.a, game.pB, game.ifB, game.ifA)]
        let layout = stacked ? AnyLayout(VStackLayout(spacing: Card.seam)) : AnyLayout(HStackLayout(spacing: Card.seam))
        layout {
            tile(ways[0], winner, trails: false)
            tile(ways[1], winner, trails: !stacked)
        }
        .fixedSize(horizontal: false, vertical: true)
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

        /// Whether you are better off with this than with the other. A point or two is no reason to look at a game twice.
        var tone: Tone {
            guard let a = yours?.n, let b = without?.n, abs(a - b) >= 0.03 else { return .neutral }
            return a > b ? .pos : .neg
        }
    }

    private func tile(_ way: Way, _ winner: TeamID?, trails: Bool) -> some View {
        let on = winner == way.team.id
        return Button {
            app.whatIf = WhatIfWords.toggled(arg, game.key, winner: way.team.id)
        } label: {
            ResultTile(team: way.team, yours: way.yours, tone: way.tone, call: winner == nil ? .open : on ? .wins : .loses, trails: trails, isSmall: isSmall, isLast: isLast)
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
    let isSmall: Bool
    let isLast: Bool
    @Environment(\.colorSchemeContrast) private var contrast
    @Environment(\.dynamicTypeSize) private var size
    @ScaledMetric(relativeTo: .footnote) private var names = 36.0

    var body: some View {
        switch call {
        case .open: words.background { shape.fill(Ink.accentFill) }.overlay { if contrast == .increased { shape.strokeBorder(Ink.words, lineWidth: 1) } }
        case .wins: words.ground(.hero, in: shape)
        case .loses: words.foregroundStyle(Ink.detail).ground(.box, in: shape)
        }
    }

    /// Round at its own end, and nearly square where it meets another.
    private var shape: UnevenRoundedRectangle {
        let end: CGFloat = 24, seam: CGFloat = 8, stacked = size.isAccessibilitySize
        let (top, bottom) = (isSmall ? seam : end, isSmall && !isLast ? seam : end)
        return UnevenRoundedRectangle(
            topLeadingRadius: trails ? seam : top, bottomLeadingRadius: trails ? seam : bottom, bottomTrailingRadius: trails || stacked ? bottom : seam,
            topTrailingRadius: trails || stacked ? top : seam, style: .continuous)
    }

    @ViewBuilder private var words: some View {
        Group { if isSmall { small } else { large } }
            .multilineTextAlignment(trails ? .trailing : .leading)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: isSmall ? trails ? .trailing : .leading : trails ? .topTrailing : .topLeading)
            .contentShape(Rectangle())
    }

    private var large: some View {
        VStack(alignment: trails ? .trailing : .leading, spacing: 0) {
            HStack(spacing: 8) {
                if !trails { crest(30) }
                // As tall for a long name as for a short one, so that the two figures stand level.
                name.frame(minHeight: size.isAccessibilitySize ? nil : names)
                if trails { crest(30) }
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
        .padding(14)
        .frame(maxWidth: .infinity, alignment: trails ? .trailing : .leading)
        .overlay(alignment: trails ? .bottomLeading : .bottomTrailing) { if call == .wins { IconImage(.helps, size: 26).padding(14) } }
    }

    private var small: some View {
        HStack(spacing: 7) {
            if !trails { crest(28) }
            VStack(alignment: trails ? .trailing : .leading, spacing: 0) {
                name
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    switch call {
                    case .open:
                        if tone != .neutral { Caret(up: tone == .pos).toned(tone) }
                        Text(yours?.text ?? "–").textRole(.label).toned(tone).contentTransition(.numericText())
                        Text("if they win").textRole(.detail).foregroundStyle(Ink.detail)
                    case .wins: Text("Picked to win").textRole(.detail)
                    case .loses: Text("Picked to lose").textRole(.detail)
                    }
                }
                .lineLimit(1)
                .minimumScaleFactor(0.8)
            }
            if trails { crest(28) }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 11)
    }

    private var name: some View {
        Text(team.name).textRole(.label).lineLimit(size.isAccessibilitySize ? nil : 2).minimumScaleFactor(0.85).truncationMode(.middle)
    }

    private func crest(_ size: CGFloat) -> some View { Crest(team: team, size: size).opacity(call == .loses ? 0.5 : 1) }
}
