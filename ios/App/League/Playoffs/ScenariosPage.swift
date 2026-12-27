import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// The games left, to pick winners in: your odds stay at the top while the games go by under them.
struct ScenariosPage: View {
    let league: League
    let arg: WhatIfArg
    @Environment(AppModel.self) private var app
    @State private var odds = LeagueWords.Odds.playoffs
    /// The last that came, for the head: it is there, with the way out, before any has and when one fails.
    @State private var latest: WhatIfSlice?
    /// How often each game's worth has been worked out further.
    @State private var weighed = 0

    var body: some View {
        Asked(league, about: .part(.standings), again: [picks, "\(weighed)"]) {
            // What was up stays until these picks are played out.
            for try await _ in try await league.run(.whatIf(arg)) {}
            latest = try await league.ask(.whatIf, arg)
            return latest
        } content: { slice in
            PartPage(league: league) { page(slice) }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .safeAreaBar(edge: .top, spacing: 0) { OddsHead(slice: latest, arg: arg) }
        .background(Ink.page)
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
                    MenuChip("\(WhatIfWords.luck(luck)) Luck", on: luck != .normal)
                }
                .accessibilityLabel("Luck")
                .accessibilityValue(WhatIfWords.luck(luck))
            }
        }
        let top = WhatIfWords.top(slice)
        if !top.isEmpty {
            GroupTitle("Key Games") { odds(of: top) }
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
            GroupTitle(week.title) { odds(of: week.games) }
            ForEach(week.games, id: \.key) { GamePick(game: $0, arg: arg) }
        }
    }

    /// What the figures on their halves are, once there are any.
    @ViewBuilder private func odds(of games: [WhatIfGame]) -> some View {
        if games.contains(where: { $0.ifA != nil }) { Text("Your odds if they win").detailed() }
    }

    private var luck: Luck { arg.luck ?? .normal }
}

/// Points of odds gained or lost.
private struct Change: View {
    let points: Int

    var body: some View { Text(WhatIfWords.change(points)).textRole(.smallFigure).toned(points > 0 ? .pos : .neg).lineLimit(1) }
}

/// Your odds under the picks, between a way to start over and the way out.
private struct OddsHead: View {
    let slice: WhatIfSlice?
    let arg: WhatIfArg
    @Environment(AppModel.self) private var app
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        let mine = slice.flatMap { WhatIfWords.rows($0, .playoffs).first { $0.line.team.mine } }
        Group {
            if size.isAccessibilitySize {
                VStack(spacing: 8) {
                    figure(mine)
                    HStack(spacing: 8) { reset; Spacer(minLength: 0); done }
                }
            } else {
                HStack(spacing: 8) { reset; figure(mine).frame(maxWidth: .infinity); done }
            }
        }
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
        .padding(6)
        .glassBar()
        .motion(.settle, value: mine?.figure.text)
        .feels(.tick, WhatIfWords.count(arg))
        .onPage()
    }

    private var reset: some View { Button("Reset") { app.whatIf = WhatIfArg() }.contentAction().disabled(WhatIfWords.untouched(arg)) }
    private var done: some View { Button("Done") { app.whatIf = nil }.contentAction(main: true) }

    private func figure(_ mine: WhatIfWords.Row?) -> some View {
        VStack(spacing: 0) {
            if let mine {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(mine.figure.text).textRole(.figure).contentTransition(.numericText())
                    if let change = mine.change { Change(points: change) }
                }
                Text("Playoff odds").textRole(.detail).foregroundStyle(Ink.detail)
            } else {
                Text(WhatIfWords.count(arg)).textRole(.body).multilineTextAlignment(.center)
            }
        }
        .foregroundStyle(Ink.words)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Spoken.sentence([
            mine.map { "\(Spoken.figure($0.figure.text)) to make the playoffs" }, mine?.change.map { "\($0 > 0 ? "up" : "down") \(abs($0))" }, WhatIfWords.count(arg),
        ]))
        .accessibilityAddTraits([.isStaticText, .updatesFrequently])
        .accessibilityIdentifier("what if")
    }
}

/// A game left: a tap on a side has it win, and another leaves it open again.
private struct GamePick: View {
    let game: WhatIfGame
    let arg: WhatIfArg
    @Environment(AppModel.self) private var app

    var body: some View {
        let winner = WhatIfWords.picked(arg, game.key)
        // Yours is first, as it is wherever two teams face.
        let turned = game.b.mine, (first, second) = turned ? (game.b, game.a) : (game.a, game.b)
        let (odds, against) = turned ? (game.pB, game.pA) : (game.pA, game.pB)
        PairCard(small: true) {
            Pair(.condensed, mine: winner.map { $0 == first.id ? .first : .second }) { place in
                if (place == .first) != turned {
                    side(game.a, against: game.b, chance: game.pA, yours: game.ifA, or: game.ifB, winner)
                } else {
                    side(game.b, against: game.a, chance: game.pB, yours: game.ifB, or: game.ifA, winner)
                }
            }
        } foot: {
            OddsLine(odds.text, against.text, odds.n, mine: first.mine ? .first : nil, teams: (first.id.rawValue, second.id.rawValue), small: true).accessibilityHidden(true)
        }
        .onPage()
        .motion(.fade, value: winner)
        .feels(.tick, winner)
    }

    private func side(_ team: TeamRef, against other: TeamRef, chance: Slices.Figure, yours: Slices.Figure?, or without: Slices.Figure?, _ winner: TeamID?) -> some View {
        let on = winner == team.id
        return Button {
            app.whatIf = WhatIfWords.toggled(arg, game.key, winner: team.id)
        } label: {
            Half(team: team, yours: yours, tone: Self.tone(yours, without), call: winner == nil ? .open : on ? .wins : .loses)
        }
        .buttonStyle(.tile)
        .accessibilityLabel(
            Spoken.sentence([
                "\(team.name) beats \(other.name)", "week \(game.week)", "\(Spoken.figure(chance.text)) to win", winner == nil ? yours.map { "puts you at \(Spoken.figure($0.text))" } : nil,
            ])
        )
        .accessibilityAddTraits(on ? .isSelected : [])
        .accessibilityIdentifier("pick \(game.key) \(team.id)")
    }

    /// Whether you are better off with this than with the other. Not by a difference nobody could see.
    private static func tone(_ yours: Slices.Figure?, _ without: Slices.Figure?) -> Tone {
        guard let yours, let without, yours.text != without.text, let a = yours.n, let b = without.n else { return .neutral }
        return a > b ? .pos : .neg
    }
}

/// A side of it: your odds if it wins, or how it is picked to go.
private struct Half: View {
    enum Call { case open, wins, loses }
    let team: TeamRef
    let yours: Slices.Figure?
    let tone: Tone
    let call: Call
    @Environment(\.trails) private var trails
    @Environment(\.dynamicTypeSize) private var size
    @ScaledMetric(relativeTo: .footnote) private var names = 36.0

    var body: some View {
        VStack(alignment: trails ? .trailing : .leading, spacing: 8) {
            Outward(spacing: 7) {
                Crest(team: team, size: 24)
                Text(team.name).textRole(.label).nameLines(team.name, size.isAccessibilitySize ? 4 : 2).minimumScaleFactor(0.8)
            }
            .frame(height: size.isAccessibilitySize ? nil : names)
            if yours != nil || call != .open {
                // What is said of an open game keeps its room, so that a pick moves nothing.
                ZStack(alignment: trails ? .trailing : .leading) {
                    if let yours { WashedFigure(yours.text, tone: tone).opacity(call == .open ? 1 : 0) }
                    switch call {
                    case .open: EmptyView()
                    case .wins: Pill("Wins", icon: .check)
                    case .loses: Text("Loses").detailed()
                    }
                }
            }
        }
        .multilineTextAlignment(trails ? .trailing : .leading)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: trails ? .topTrailing : .topLeading)
        // All of the half answers, to its edges.
        .padding(13)
        .contentShape(Rectangle())
        .padding(-13)
    }
}
