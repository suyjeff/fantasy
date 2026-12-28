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
        let top = WhatIfWords.top(slice), now = WhatIfWords.rows(slice, .playoffs).first { $0.line.team.mine }?.figure.n
        if !top.isEmpty {
            GroupTitle("Key Games") { Text("Tap who wins") }
            ForEach(top, id: \.key) { GamePick(game: $0, arg: arg, now: now) }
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
            ForEach(week.games, id: \.key) { GamePick(game: $0, arg: arg, now: now, titled: true) }
        }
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
    private var done: some View { Button("Done") { app.whatIf = nil }.contentAction(main: true).flatActions(false) }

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

/// A game left, with a row for each way it can go: who wins, how likely that is, and where it puts your odds. A tap has it go
/// that way, and another leaves it open again.
private struct GamePick: View {
    let game: WhatIfGame
    let arg: WhatIfArg
    /// Your odds as they stand, which a row's colour is measured from.
    let now: Double?
    /// Under a title of its own that says when it is.
    var titled = false
    @Environment(AppModel.self) private var app

    var body: some View {
        let winner = WhatIfWords.picked(arg, game.key)
        let when = WhatIfWords.when(game, titled: titled), known = game.ifA != nil
        VStack(alignment: .leading, spacing: 10) {
            if when != nil || known {
                HStack(spacing: 12) {
                    if let when { Text(when) }
                    Spacer(minLength: 0)
                    // It keeps its room, so that a pick moves nothing.
                    Text("Your odds").opacity(winner == nil && known ? 1 : 0)
                }
                .detailed()
                .padding(.horizontal, 12)
                .accessibilityHidden(true)
            }
            VStack(spacing: Card.seam) {
                // Yours is first, as it is wherever two teams face.
                if game.b.mine {
                    way(game.b, over: game.a, game.pB, puts: game.ifB, or: game.ifA, winner)
                    way(game.a, over: game.b, game.pA, puts: game.ifA, or: game.ifB, winner)
                } else {
                    way(game.a, over: game.b, game.pA, puts: game.ifA, or: game.ifB, winner)
                    way(game.b, over: game.a, game.pB, puts: game.ifB, or: game.ifA, winner)
                }
            }
        }
        .padding(10)
        .padding(.top, when != nil || known ? 6 : 0)
        .ground(.panel, in: RoundedRectangle(cornerRadius: 32, style: .continuous))
        .onPage()
        .motion(.fade, value: winner)
        .feels(.tick, winner)
    }

    private func way(_ team: TeamRef, over other: TeamRef, _ chance: Slices.Figure, puts yours: Slices.Figure?, or without: Slices.Figure?, _ winner: TeamID?) -> some View {
        let on = winner == team.id
        return Button {
            app.whatIf = WhatIfWords.toggled(arg, game.key, winner: team.id)
        } label: {
            WayRow(team: team, chance: chance, yours: yours, tone: Self.tone(yours, without), moved: Self.moved(yours, from: now), call: winner == nil ? .open : on ? .wins : .loses)
        }
        .buttonStyle(.tile)
        .accessibilityLabel(
            Spoken.sentence([
                "\(team.name) beats \(other.name)", "week \(game.week)", "\(Spoken.figure(chance.text)) likely", winner == nil ? yours.map { "puts you at \(Spoken.figure($0.text))" } : nil,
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
    private static func moved(_ yours: Slices.Figure?, from now: Double?) -> Double { yours?.n.flatMap { a in now.map { abs(a - $0) } } ?? 0 }
}

/// One way it can go. Its colour says whether that is good for you, and how strong it is by how much. Picked, it is solid, and
/// the other steps back.
private struct WayRow: View {
    enum Call { case open, wins, loses }
    let team: TeamRef
    let chance: Slices.Figure
    let yours: Slices.Figure?
    let tone: Tone
    let moved: Double
    let call: Call
    @Environment(\.dynamicTypeSize) private var size
    @Environment(\.colorScheme) private var scheme
    @Environment(\.colorSchemeContrast) private var contrast

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 22, style: .continuous)
        switch call {
        case .open:
            row.background { shape.fill(Ink.box) }
                .background { if contrast != .increased, let ink = tone.ink { shape.fill(Ink.panel).overlay { shape.fill(ink.opacity(Wash.stake(moved, dark: scheme == .dark))) } } }
                .clipShape(shape)
                .overlay { if contrast == .increased { shape.strokeBorder(tone.ink ?? .words, lineWidth: 1) } }
        case .wins: row.ground(.hero, in: shape)
        case .loses: row.foregroundStyle(Ink.detail)
        }
    }

    private var row: some View {
        Beside(spacing: 12) {
            HStack(spacing: 12) {
                Crest(team: team).opacity(call == .loses ? 0.5 : 1)
                VStack(alignment: .leading, spacing: 0) {
                    // Shortened in the middle, so that what becomes of a long name is always there.
                    Text(call == .open ? "If \(team.name) win" : "\(team.name) \(call == .wins ? "win" : "lose")").textRole(.body)
                        .lineLimit(size.isAccessibilitySize ? nil : 2).truncationMode(.middle)
                    let tinted = call == .open && tone != .neutral
                    Text("\(chance.text) likely").textRole(.detail).foregroundStyle(tinted ? AnyShapeStyle(Ink.words.opacity(Wash.second)) : AnyShapeStyle(Ink.detail))
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            end.fixedSize()
        }
        .multilineTextAlignment(.leading)
        .padding(.leading, 12).padding(.trailing, 16).padding(.vertical, 8)
        .frame(maxWidth: .infinity, minHeight: 60, alignment: .leading)
        .contentShape(Rectangle())
    }

    @ViewBuilder private var end: some View {
        switch call {
        case .open:
            if let yours {
                HStack(spacing: 4) {
                    if tone != .neutral { IconImage(tone == .pos ? .rises : .falls, size: 18) }
                    Text(yours.text).textRole(.large).contentTransition(.numericText())
                }
                .toned(tone)
            }
        case .wins: IconImage(.helps, size: 26)
        case .loses: EmptyView()
        }
    }
}
