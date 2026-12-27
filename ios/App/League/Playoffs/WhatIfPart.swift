import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// The race with some results picked: your odds stay at the top while the games go by under them.
struct WhatIfPart: View {
    let league: League
    let arg: WhatIfArg
    @Binding var odds: LeagueWords.Odds
    @Environment(AppModel.self) private var app
    /// How often the swings have been worked out further.
    @State private var weighed = 0

    var body: some View {
        Asked(league, about: .part(.playoffs), again: [picks, "\(weighed)"]) {
            // What was up stays until these picks are played out.
            for try await _ in try await league.run(.whatIf(arg)) {}
            return try await league.ask(.whatIf, arg)
        } content: { slice in
            PartPage(league: league) { page(slice) }
                .safeAreaInset(edge: .top, spacing: 0) { WhatIfBar(slice: slice, arg: arg) }
        }
        .task(id: "\(league.round) \(picks)") {
            // Each game's worth is a help, and the picks work without it.
            do { for try await _ in try await league.run(.levers(arg)) { weighed += 1 } } catch {}
        }
    }

    private var picks: String { ((arg.picks ?? []).map { "\($0.key)=\($0.winner)" }.sorted() + [(arg.luck ?? .normal).rawValue]).joined(separator: " ") }

    @ViewBuilder private func page(_ slice: WhatIfSlice) -> some View {
        PageHead {
            FilterRow {
                OptionMenu("Luck", selection: Binding { arg.luck ?? .normal } set: { app.whatIf = WhatIfArg(picks: arg.picks, luck: $0) }, options: Luck.allCases.map { .init($0, WhatIfWords.luck($0), detail: WhatIfWords.key($0)) })
                if slice.games.contains(where: \.mine) {
                    Menu {
                        Button("Win Them All") { app.whatIf = WhatIfWords.out(arg, slice.games, winning: true) }
                        Button("Lose Them All") { app.whatIf = WhatIfWords.out(arg, slice.games, winning: false) }
                    } label: {
                        MenuChip("Your Games")
                    }
                }
                Button("Simulate the Season") { app.trail.open(.season) }.contentAction().accessibilityHint("Plays it to the end once, with these picks")
            }
        }
        let top = WhatIfWords.top(slice)
        if !top.isEmpty {
            GroupTitle("Games That Move Your Odds")
            ForEach(top, id: \.key) { GamePick(game: $0, arg: arg, dated: true) }
        }
        Panel("The Race") {
            OptionMenu("Odds", selection: $odds, options: LeagueWords.Odds.allCases.map { .init($0, $0.title) })
            Lines(WhatIfWords.rows(slice, odds)) { row in
                RaceRow(line: row.line, figure: row.figure, change: row.change, odds: odds)
            }
        }
        ForEach(WhatIfWords.weeks(slice), id: \.week) { week in
            GroupTitle("Week \(week.week)")
            ForEach(week.games, id: \.key) { GamePick(game: $0, arg: arg, dated: false) }
        }
    }
}

/// Your odds as they were and as they are now, and the way out.
private struct WhatIfBar: View {
    let slice: WhatIfSlice
    let arg: WhatIfArg
    @Environment(AppModel.self) private var app
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        let mine = WhatIfWords.rows(slice, .playoffs).first { $0.line.team.mine }
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    if let mine {
                        Text(mine.figure.text).textRole(.statFigure).contentTransition(.numericText())
                        if let change = mine.change { Text(WhatIfWords.change(change)).textRole(.rowFigure).toned(change > 0 ? .pos : .neg) }
                        if !size.isAccessibilitySize { Text("to make the playoffs").detailed() }
                    } else {
                        Text("What If").textRole(.sectionHeader)
                    }
                }
                Text(WhatIfWords.count(arg)).detailed()
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Spoken.sentence([
                mine.map { "\(Spoken.figure($0.figure.text)) to make the playoffs" },
                mine?.change.map { "\($0 > 0 ? "up" : "down") \(abs($0))" }, WhatIfWords.count(arg),
            ]))
            .accessibilityAddTraits([.isStaticText, .updatesFrequently])
            .accessibilityIdentifier("what if")
            Spacer(minLength: 0)
            if !WhatIfWords.untouched(arg) { Button("Reset") { app.whatIf = WhatIfArg() }.frame(minHeight: 44) }
            Button("Done") { app.whatIf = nil }.fontWeight(.semibold).frame(minHeight: 44)
        }
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
        .padding(.horizontal, 16)
        .padding(.vertical, 6)
        .background(Color.page)
        .motion(.settle, value: mine?.figure.text)
        .sensoryFeedback(.tick, trigger: WhatIfWords.count(arg))
    }
}

/// One game left, the two teams facing each other on one card: tap a side to have it win, and again to leave it to chance.
private struct GamePick: View {
    let game: WhatIfGame
    let arg: WhatIfArg
    /// Says its week, where the games around it are from others.
    let dated: Bool
    @Environment(AppModel.self) private var app

    var body: some View {
        Panel {
            Faceoff { place in
                if place == .first {
                    side(game.a, against: game.b, chance: game.pA, mine: game.ifA)
                } else {
                    side(game.b, against: game.a, chance: game.pB, mine: game.ifB)
                }
            }
            if let note { Text(note).detailed().multilineTextAlignment(.center).frame(maxWidth: .infinity) }
        }
        .sensoryFeedback(.tick, trigger: WhatIfWords.picked(arg, game.key))
    }

    private var note: String? {
        let worth = game.swing.flatMap { ($0.n ?? 0) >= 0.01 ? "worth \($0.text) to you" : nil }
        let said = [dated ? "Week \(game.week)" : nil, worth].compactMap { $0 }.joined(separator: ", ")
        return said.isEmpty ? nil : said.prefix(1).uppercased() + said.dropFirst()
    }

    private func side(_ team: TeamRef, against other: TeamRef, chance: Slices.Figure, mine: Slices.Figure?) -> some View {
        let winner = WhatIfWords.picked(arg, game.key), on = winner == team.id
        let detail = on ? "Wins" : winner != nil ? "Loses" : "\(chance.text) to win"
        return Button {
            app.whatIf = WhatIfWords.toggled(arg, game.key, winner: team.id)
        } label: {
            VStack(spacing: 6) {
                Crest(team: team, size: 48)
                    .overlay(alignment: .bottomTrailing) {
                        if on {
                            IconImage(.check, size: 14).foregroundStyle(Color.ink(.onAccent)).padding(3).background(Color.ink(Accent.violet.ink), in: .circle).offset(x: 5, y: 5)
                        }
                    }
                Text(team.name).textRole(.rowName).lineLimit(3).fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                Text(detail).textRole(.rowDetail).foregroundStyle(on ? Color.primary : Color.ink(.detail))
                if let mine { Text("Puts you at \(mine.text)").detailed() }
            }
            .multilineTextAlignment(.center)
            .padding(.vertical, 10)
            .padding(.horizontal, 8)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(on ? Color.ink(.insightFill) : .clear, in: .rect(cornerRadius: 16, style: .continuous))
            .contentShape(Rectangle())
        }
        .buttonStyle(.tile)
        .accessibilityLabel(Spoken.sentence(["\(team.name) beats \(other.name)", "week \(game.week)", Spoken.figure(detail), mine.map { "\(Spoken.figure($0.text)) for you" }]))
        .accessibilityAddTraits(on ? .isSelected : [])
        .accessibilityIdentifier("pick \(game.key) \(team.id)")
    }
}

/// A team in the race: its odds, and what picks did to them.
struct RaceRow: View {
    let line: RaceLine
    let figure: Slices.Figure
    var change: Int?
    let odds: LeagueWords.Odds

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            TeamLine(
                team: line.team, detail: LeagueWords.detail(line.record, line.status),
                said: ["\(Spoken.figure(figure.text)) to \(odds.title.lowercased())", change.map { "\($0 > 0 ? "up" : "down") \(abs($0))" }]
            ) {
                RowFigures(figure.text)
                if let change { Text(WhatIfWords.change(change)).textRole(.detailFigure).toned(change > 0 ? .pos : .neg) }
            }
            if let share = figure.n { Meter(share, of: 1) }
        }
        .padding(.vertical, 2)
    }
}
