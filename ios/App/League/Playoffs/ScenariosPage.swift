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
    /// The teams have dropped into the first card, which they do once.
    @State private var isDown = false

    var body: some View {
        // `Asked` says why.
        let _ = (odds, week, showsAll, isDown)
        Asked(league, about: .part(.standings), again: picks, after: weighed) {
            // What was up stays until these picks are played out.
            for try await _ in try await league.run(.whatIf(arg)) {}
            return try await league.ask(.whatIf, arg)
        } content: { slice in
            PullPage { await league.pulled() } content: {
                LazyVStack(spacing: 0, pinnedViews: .sectionHeaders) {
                    About(teams: slice.before.map(\.team), isDown: $isDown)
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
            Lines(WhatIfWords.rows(slice, odds), spacing: 8) { row in
                TeamLine(
                    team: row.line.team, detail: LeagueWords.detail(row.line.record, row.line.status),
                    said: ["\(Spoken.figure(row.figure.text)) \(odds.verb)", row.change.map { "\($0 > 0 ? "up" : "down") \(abs($0))" }]
                ) {
                    RowFigures(row.figure.text)
                    if let change = row.change { Change(points: change) }
                }
            }
            .padding(.top, 6)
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

/// What the page is for: everybody in the league, over what to do with them.
private struct About: View {
    let teams: [TeamRef]
    @Binding var isDown: Bool

    var body: some View {
        Panel {
            VStack(spacing: 16) {
                Everybody(teams: teams, isDown: $isDown)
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
}

/// Every team in the league, around what they play for. They drop from over the card and settle where they lie, once for each time
/// the page is opened. Each place was set for a league of its size, so that nobody covers anybody.
private struct Everybody: View {
    private let teams: [TeamRef]
    private let toss: Toss
    @Binding private var isDown: Bool
    private let tumble: Tumble
    /// By how many teams there are. One takes a few milliseconds to work out.
    private static var tumbles: [Int: Tumble] = [:]
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    init(teams: [TeamRef], isDown: Binding<Bool>) {
        toss = Toss.all.first { $0.places.count >= teams.count } ?? Toss.all[Toss.all.count - 1]
        // Yours has the largest place, and the others an order that isn't the standings.
        self.teams = Array((teams.filter(\.mine) + teams.filter { !$0.mine }.sorted { $0.id.rawValue < $1.id.rawValue }).prefix(toss.places.count))
        _isDown = isDown
        let count = self.teams.count
        tumble = Self.tumbles[count] ?? Tumble(Array(toss.places.prefix(count)), around: toss.middle, from: -toss.size.height / 2 - Card.inset - 2)
        Self.tumbles[count] = tumble
    }

    var body: some View {
        GeometryReader { room in
            let scale = room.size.width / toss.size.width
            ZStack {
                ForEach(Array(teams.enumerated()), id: \.element.id) { index, team in
                    Crest(team: team, size: toss.places[index].size * scale).modifier(falling(index + 1, scale, in: room.size))
                }
                trophy(toss.middle.size * scale).modifier(falling(0, scale, in: room.size))
            }
            .animation(reduceMotion ? nil : .linear(duration: Tumble.length), value: isDown)
        }
        .aspectRatio(toss.size.width / toss.size.height, contentMode: .fit)
        .frame(maxWidth: toss.size.width)
        .frame(maxWidth: .infinity)
        // They come in at the card's own edge, with room to land in.
        .padding([.top, .horizontal], Card.inset)
        .padding(.bottom, 20)
        .clipShape(UnevenRoundedRectangle(topLeadingRadius: Card.radius, topTrailingRadius: Card.radius, style: .continuous))
        .padding([.top, .horizontal], -Card.inset)
        .padding(.bottom, -20)
        .dynamicTypeSize(...DynamicTypeSize.large)
        // Once: coming back to the page doesn't drop them again.
        .onAppear { isDown = true }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private func falling(_ index: Int, _ scale: CGFloat, in room: CGSize) -> Falling {
        Falling(time: isDown ? Tumble.length : 0, index: index, tumble: tumble, scale: scale, middle: CGPoint(x: room.width / 2, y: room.height / 2))
    }

    /// As the bracket's final is marked, in the shape of a team's picture.
    private func trophy(_ size: CGFloat) -> some View {
        IconImage(.trophy, size: size * 0.58).foregroundStyle(Ink.warn)
            .frame(width: size, height: size)
            .background(Ink.gold.opacity(0.3), in: .rect(cornerRadius: size * 0.3, style: .continuous))
    }
}

/// One of them where it is `time` seconds into the fall.
private struct Falling: ViewModifier, Animatable {
    nonisolated var time: Double
    let index: Int
    let tumble: Tumble
    let scale: CGFloat
    let middle: CGPoint

    nonisolated var animatableData: Double {
        get { time }
        set { time = newValue }
    }

    func body(content: Content) -> some View {
        let at = tumble.piece(index, at: time)
        content
            .rotationEffect(.degrees(at.turn))
            .position(x: middle.x + at.x * scale, y: middle.y + at.y * scale)
    }
}

/// Where the pictures of a league lie around the trophy: each from the middle, with its size and how far it is turned. The first
/// place is yours.
private struct Toss {
    let size: CGSize
    let middle: Tumble.Piece
    let places: [Tumble.Piece]

    private init(_ width: CGFloat, _ height: CGFloat, middle: (CGFloat, CGFloat, CGFloat, CGFloat), _ places: [(CGFloat, CGFloat, CGFloat, CGFloat)]) {
        size = CGSize(width: width, height: height)
        self.middle = Tumble.Piece(x: middle.0, y: middle.1, size: middle.2, turn: middle.3)
        self.places = places.map { Tumble.Piece(x: $0.0, y: $0.1, size: $0.2, turn: $0.3) }
    }

    /// By how many teams there are. An odd one out leaves the last place empty.
    static let all = [
        Toss(272, 155, middle: (25, 13, 74, 0), [
            (103, -21, 62, -4), (-49, 40, 58, 5), (-106, 2, 52, 10), (93, 47, 56, 4), (-43, -23, 50, -4), (41, -52, 48, 4),
        ]),
        Toss(313, 180, middle: (3, 1, 72, 0), [
            (-122, 1, 58, 12), (74, -32, 54, 4), (-64, 35, 48, -4), (73, 31, 52, -6), (16, -65, 46, -4), (130, -2, 50, 4),
            (-61, -15, 42, -4), (21, 67, 44, -4),
        ]),
        Toss(290, 177, middle: (-1, 4, 70, 0), [
            (62, -58, 54, 8), (118, 26, 50, 6), (-110, -25, 44, 8), (66, -1, 48, 9), (-62, -21, 42, 8), (-119, 24, 46, 8),
            (-67, 29, 38, -10), (59, 52, 40, -4), (-14, 65, 44, 4), (115, -28, 36, -14),
        ]),
        Toss(264, 165, middle: (2, 4, 66, 0), [
            (-64, 26, 52, 4), (-57, -28, 46, 4), (111, 27, 40, 4), (-4, -59, 44, -4), (63, -5, 38, -7), (-106, -39, 42, 4),
            (-114, 44, 34, -4), (49, -49, 36, 4), (63, 41, 40, -13), (-112, 5, 32, -5), (5, 63, 36, -4), (109, -18, 38, 6),
        ]),
        Toss(297, 156, middle: (13, -2, 62, 0), [
            (120, 16, 48, -13), (67, 37, 42, 4), (-126, 12, 38, -10), (-80, -9, 40, 5), (14, -56, 36, 4), (10, 57, 40, -4),
            (58, -50, 32, 12), (-52, 36, 34, 4), (-37, -54, 38, -16), (-121, -30, 30, -4), (69, -8, 34, -4), (108, -29, 36, -13),
            (-39, -4, 32, 4), (-78, -53, 30, -13),
        ]),
        Toss(299, 157, middle: (-6, 11, 60, 0), [
            (-64, -36, 44, -7), (90, -19, 40, 11), (129, 13, 36, 10), (-13, -44, 38, 4), (32, -59, 34, -12), (-61, 48, 38, -6),
            (87, 25, 30, -7), (-132, 13, 32, 5), (-110, -29, 36, -9), (-95, 13, 28, -8), (-59, 8, 32, -5), (-102, 51, 34, -6),
            (48, 12, 30, -12), (46, -24, 30, -13), (6, 63, 28, -5), (47, 49, 32, -9),
        ]),
    ]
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
                            HStack(spacing: 3) {
                                IconImage(.close, size: 13, relativeTo: .footnote)
                                Text("Clear").textRole(.label)
                            }
                            .foregroundStyle(Ink.words).padding(.horizontal, 10).frame(minHeight: 44).contentShape(Rectangle())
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
            // As far apart as they are from the card's edge, each the same shape as one of yours.
            VStack(spacing: 8) {
                ForEach(shown.games, id: \.key) { ResultTiles(game: $0, arg: arg, isSmall: true) }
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
    /// One of several on a card.
    var isSmall = false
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
            ResultTile(team: way.team, yours: way.yours, tone: way.tone, call: winner == nil ? .open : on ? .wins : .loses, trails: trails, isSmall: isSmall)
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

/// A team to win a game, on a quiet box until it is picked. Then it is solid with a check, and the other steps back.
private struct ResultTile: View {
    enum Call { case open, wins, loses }
    let team: TeamRef
    let yours: Slices.Figure?
    let tone: Tone
    let call: Call
    let trails: Bool
    let isSmall: Bool
    @Environment(\.colorSchemeContrast) private var contrast
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        switch call {
        case .open: words.background { shape.fill(Ink.box) }.overlay { if contrast == .increased { shape.strokeBorder(Ink.words, lineWidth: 1) } }
        case .wins: words.ground(.hero, in: shape)
        case .loses: words.foregroundStyle(Ink.detail).background { shape.fill(Ink.box.opacity(0.5)) }
        }
    }

    /// Round at its own end, and nearly square where it meets another.
    private var shape: UnevenRoundedRectangle {
        let end: CGFloat = 24, seam: CGFloat = 8, stacked = size.isAccessibilitySize
        let (leading, trailing) = (trails ? seam : end, trails || stacked ? end : seam)
        return UnevenRoundedRectangle(
            topLeadingRadius: leading, bottomLeadingRadius: leading, bottomTrailingRadius: trailing, topTrailingRadius: trailing, style: .continuous)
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
                name
                if trails { crest(30) }
            }
            // The two figures stand level, however many lines either name takes.
            Spacer(minLength: 8)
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
        .overlay(alignment: trails ? .bottomLeading : .bottomTrailing) {
            // Where the check goes, before there is one.
            if call != .loses { IconImage(.helps, size: 26).foregroundStyle(call == .wins ? AnyShapeStyle(Ink.words) : AnyShapeStyle(Ink.words.opacity(0.12))).padding(14) }
        }
    }

    private var small: some View {
        HStack(spacing: 7) {
            if !trails { crest(28) }
            VStack(alignment: trails ? .trailing : .leading, spacing: 1) {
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
        Text(team.name).textRole(.title).lineLimit(size.isAccessibilitySize ? nil : 2).minimumScaleFactor(0.85).truncationMode(.middle)
    }

    private func crest(_ size: CGFloat) -> some View { Crest(team: team, size: size).opacity(call == .loses ? 0.5 : 1) }
}
