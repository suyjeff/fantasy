import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Two to four players for one place in your lineup: who is likeliest to score the most, by how much, and what would change it.
struct StartSitTray: View {
    let ids: [PlayerID]
    let league: League

    var body: some View {
        Asked(league, about: .startSit(ids)) {
            try await league.ask(.startSit, StartSitArg(players: ids))
        } content: { slice in
            TrayPage("Start or Sit", shows: .startSit(slice.options.compactMap(\.players.first?.id))) { StartSitPage(slice: slice) }
        }
    }
}

/// One of them: his odds, and what is known of his game.
private struct Choice: Identifiable {
    let option: StartSitOption
    let player: PlayerRef
    let facts: StartSitPlayer?
    let picked: Bool
    var id: PlayerID { player.id }

    /// "vs CIN, Sun".
    var game: String { [facts?.game, facts?.day].compactMap { $0 }.joined(separator: ", ") }
    var spoken: String {
        Spoken.sentence([
            player.spoken, picked ? "the pick" : nil, option.top.isNone ? nil : "\(Spoken.figure(option.top.text)) to score most", "projected \(option.exp.text)",
            facts.map { WeekWords.spoken(game: $0.game) }, facts?.day,
        ])
    }
}

private struct StartSitPage: View {
    let slice: StartSitSlice
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        // In the order they were asked in, whoever has the place first.
        let choices = slice.options.compactMap { option in
            option.players.first.map { player in Choice(option: option, player: player, facts: slice.players.first { $0.player.id == player.id }, picked: option.key == slice.pick) }
        }
        if let problem = slice.problem { Panel { Text(problem).textRole(.body).fixedSize(horizontal: false, vertical: true) } }
        if choices.count == 2 {
            versus(choices[0], choices[1])
        } else if !choices.isEmpty {
            several(choices)
        }
        edge
        let reasons = (slice.why.map { [Reason($0, .pos)] } ?? []) + slice.reasons.map { Reason($0) }
        if !reasons.isEmpty { Panel("Reasons") { Reasons(reasons) } }
        let faced = choices.filter { $0.facts?.matchup != nil }
        if !faced.isEmpty { Panel("Matchups") { Lines(faced) { choice in if let matchup = choice.facts?.matchup { Faced(player: choice.player, matchup: matchup) } } } }
        if !slice.scenarios.isEmpty { Panel("Reasons to Switch") { Reasons(slice.scenarios.map { Reason($0.text) }) } }
    }

    /// Two of them: their odds as the figures, and under them everything else that is measured of both.
    private func versus(_ a: Choice, _ b: Choice) -> some View {
        Panel(inset: 8) {
            Pair(.full, mine: a.picked ? .first : b.picked ? .second : nil, mark: .none) { ChoiceHalf(choice: $0 == .first ? a : b) }
                .accessibilityHidden(true)
                .overlay {
                    let layout = size.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 0)) : AnyLayout(HStackLayout(spacing: 0))
                    layout {
                        ForEach([a, b]) { choice in Opens(.player(choice.id), said: choice.spoken, press: .tile) { Color.clear.frame(maxHeight: .infinity) } }
                    }
                }
            Comparison(rows([a, b]), names: [a.player.full, b.player.full]).padding(.horizontal, 14).padding(.top, 8)
        }
    }

    /// Three or four: each at the head of his column.
    private func several(_ choices: [Choice]) -> some View {
        let isLong = choices.contains { $0.player.brief.count > (choices.count > 3 ? 7 : 10) }
        return Panel {
            MeasureRow {
                ForEach(choices) { choice in
                    Opens(.player(choice.id), said: choice.spoken, press: .tile) {
                        VStack(spacing: 4) {
                            // Whom it comes down to is in a ring of your colour with the word on it, and otherwise as the rest are.
                            Face(player: choice.player, size: choices.count > 3 ? 48 : 58, marked: !choice.picked)
                                .overlay { if choice.picked { Circle().strokeBorder(Ink.hero, lineWidth: 3).padding(-5) } }
                                .overlay(alignment: .bottom) { if choice.picked { StartTag().offset(y: 13) } }
                                .padding(.top, 5)
                                .padding(.bottom, 16)
                            // Room for two lines under each once one needs them, so that all stay one size and level.
                            Text(choice.player.brief).textRole(.title).lineLimit(isLong ? 2 : 1, reservesSpace: true).minimumScaleFactor(0.8).multilineTextAlignment(.center)
                            // Its day on a line of its own: a column has no room for both.
                            VStack(spacing: 0) { ForEach([choice.facts?.game, choice.facts?.day].compactMap { $0 }, id: \.self) { Text($0) } }.detailed().lineLimit(1).minimumScaleFactor(0.8)
                        }
                        .frame(maxWidth: .infinity)
                    }
                }
            } corner: {
                verdict.frame(height: size.isAccessibilitySize ? nil : 5 + (choices.count > 3 ? 48 : 58) + 5)
            }
            .padding(.bottom, 10)
            Comparison([row("Top score", choices.map(\.option.top))] + rows(choices), names: choices.map(\.player.full))
        }
    }

    /// How sure the pick is, in the middle of the pictures' height.
    private var verdict: some View {
        let call = TeamWords.verdict(slice)
        return VStack(alignment: .leading, spacing: 4) {
            switch call {
            case .clear: IconImage(.helps, size: 24).foregroundStyle(Ink.up)
            case .close: IconImage(.balance, size: 24).foregroundStyle(Ink.warn)
            case .none: IconImage(.unsure, size: 24).foregroundStyle(Ink.detail)
            }
            Text(call.rawValue).textRole(.label).lineLimit(2).minimumScaleFactor(0.8)
        }
    }

    /// What the pick is worth, and what else to know about it.
    @ViewBuilder private var edge: some View {
        let odds = slice.odds.n.map { abs($0) >= 0.0005 } ?? false
        let items = [
            slice.points.isNone ? nil : StatItem("Points gained", slice.points.text), odds ? StatItem("Win odds", slice.odds.text, tone: Tone.of(slice.odds.n ?? 0, edge: 0)) : nil,
        ].compactMap { $0 }
        if !items.isEmpty { FigureTiles(items) }
        if let tip = slice.tip { Banner(tip, icon: .tip).onPage() }
    }

    private func rows(_ choices: [Choice]) -> [ComparisonRow] {
        let facts = choices.compactMap(\.facts)
        return [row("Projected", choices.map(\.option.exp))]
            + (facts.count < choices.count
                ? []
                : [
                    row("Ceiling", facts.map(\.ceiling)), row("Floor", facts.map(\.floor)), row("Boom", facts.map(\.boom)), row("Bust", facts.map(\.bust), less: true),
                ])
            // Where nobody is in doubt there is nothing to weigh.
            + (facts.count == choices.count && facts.contains { ($0.play.n ?? 0) < 0.995 } ? [row("Odds to play", facts.map(\.play))] : [])
    }

    /// The best is marked only where one is better than the rest.
    private func row(_ label: String, _ figures: [Slices.Figure], less: Bool = false) -> ComparisonRow {
        let values = figures.map { $0.n ?? 0 }
        let best = less ? values.min() : values.max()
        let one = values.filter { $0 == best }.count == 1 && Set(figures.map(\.text)).count > 1
        return ComparisonRow(label, figures.map(\.text), best: one ? values.firstIndex { $0 == best } : nil)
    }
}

/// The defense one of them is up against: what it gives up to his position, and in a word what that makes of his game.
private struct Faced: View {
    let player: PlayerRef
    let matchup: ReasonLine

    var body: some View {
        let word = matchup.tone == .pos ? "Easy" : matchup.tone == .neg ? "Tough" : "Average"
        ListRow(player.brief, detail: matchup.text) { Face(player: player, size: 36, marked: false) } figures: { Pill(word, tone: matchup.tone.drawn) }
            .said(Spoken.sentence([player.name, word, matchup.text]))
    }
}

/// On the picture of whoever is picked.
private struct StartTag: View {
    var body: some View {
        Text("Start").textRole(.label).foregroundStyle(Ink.onHero)
            .padding(.horizontal, 10)
            .frame(minHeight: 24)
            .background(Ink.hero, in: .capsule)
            .background { Capsule().fill(Ink.panel).padding(-2) }
            .fixedSize()
            .dynamicTypeSize(...DynamicTypeSize.large)
    }
}

/// One of two, with his odds as the figure.
private struct ChoiceHalf: View {
    let choice: Choice
    @Environment(\.dynamicTypeSize) private var size
    @ScaledMetric(relativeTo: .footnote) private var names = 38.0

    var body: some View {
        Face(player: choice.player, size: 56)
        // As tall for a long name as for a short one, so the two figures stand level.
        Text(choice.player.full).textRole(.label).lineLimit(2).minimumScaleFactor(0.85).frame(height: size.isAccessibilitySize ? nil : names).padding(.top, 8)
        Text(choice.game).detailed().lineLimit(1).minimumScaleFactor(0.85)
        Text(choice.option.top.text).textRole(.hero).contentTransition(.numericText()).lineLimit(1).minimumScaleFactor(0.6).padding(.top, 6)
        Text("to score more").detailed()
    }
}
