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
        let defenses = choices.compactMap { choice in choice.facts?.matchup.map { Reason($0.text, $0.tone.drawn, claim: choice.player.short) } }
        if !defenses.isEmpty { Panel("Opposing Defenses") { Reasons(defenses) } }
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
            Comparison(rows([a, b]), names: [a.player.name, b.player.name]).padding(.horizontal, 14).padding(.top, 8)
        }
    }

    /// Three or four: each at the head of his column.
    private func several(_ choices: [Choice]) -> some View {
        Panel {
            HStack(alignment: .top, spacing: Card.seam) {
                ForEach(choices) { choice in
                    Opens(.player(choice.id), said: choice.spoken, press: .tile) {
                        VStack(spacing: 4) {
                            Face(player: choice.player, size: 44)
                            Text(choice.player.short).textRole(choice.picked ? .label : .detail).lineLimit(1).minimumScaleFactor(0.8)
                            Text(choice.game).detailed().multilineTextAlignment(.center).lineLimit(2)
                        }
                        .frame(maxWidth: .infinity)
                    }
                }
            }
            .padding(.bottom, 12)
            Comparison([row("Odds to score most", choices.map(\.option.top))] + rows(choices), names: choices.map(\.player.name))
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
                    row("Odds to play", facts.map(\.play)),
                ])
    }

    /// The best is marked only where one is better than the rest.
    private func row(_ label: String, _ figures: [Slices.Figure], less: Bool = false) -> ComparisonRow {
        let values = figures.map { $0.n ?? 0 }
        let best = less ? values.min() : values.max()
        let one = values.filter { $0 == best }.count == 1 && Set(figures.map(\.text)).count > 1
        return ComparisonRow(label, figures.map(\.text), best: one ? values.firstIndex { $0 == best } : nil)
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
        Text(choice.player.name).textRole(.label).lineLimit(2).minimumScaleFactor(0.85).frame(height: size.isAccessibilitySize ? nil : names).padding(.top, 8)
        Text(choice.game).detailed().lineLimit(1).minimumScaleFactor(0.85)
        Text(choice.option.top.text).textRole(.hero).contentTransition(.numericText()).lineLimit(1).minimumScaleFactor(0.6).padding(.top, 6)
        Text("to score more").detailed()
    }
}
