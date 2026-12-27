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
            TrayPage(slice.headline.isEmpty ? "Start or Sit" : slice.headline, shows: .startSit(slice.options.compactMap(\.players.first?.id))) { StartSitPage(slice: slice) }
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
        if let problem = slice.problem { Panel { Text(problem).textRole(.prose).fixedSize(horizontal: false, vertical: true) } }
        if choices.count == 2 {
            versus(choices[0], choices[1])
        } else if !choices.isEmpty {
            Panel("Odds to Score Most") { Lines(choices.sorted { ($0.option.top.n ?? 0) > ($1.option.top.n ?? 0) }) { line($0) } }
        }
        edge
        ranges(choices.compactMap(\.facts))
        if !slice.reasons.isEmpty { Panel("Reasons") { Reasons(slice.reasons.map { Reason($0) }).padding(.top, 4) } }
        let defenses = choices.compactMap { choice in choice.facts?.matchup.map { Reason($0.text, $0.tone.drawn, claim: choice.player.short) } }
        if !defenses.isEmpty { Panel("Opposing Defenses") { Reasons(defenses).padding(.top, 4) } }
        if !slice.scenarios.isEmpty { Panel("Reasons to Switch") { Reasons(slice.scenarios.map { Reason($0.text) }).padding(.top, 4) } }
    }

    private func versus(_ a: Choice, _ b: Choice) -> some View {
        Panel(inset: 8) {
            Pair(.full, mine: a.picked ? .first : b.picked ? .second : nil) { ChoiceHalf(choice: $0 == .first ? a : b) }
                .accessibilityHidden(true)
                .overlay {
                    let layout = size.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 0)) : AnyLayout(HStackLayout(spacing: 0))
                    layout {
                        ForEach([a, b]) { choice in Opens(.player(choice.id), said: choice.spoken, press: .tile) { Color.clear.frame(maxHeight: .infinity) } }
                    }
                }
        }
    }

    private func line(_ choice: Choice) -> some View {
        Opens(.player(choice.id), said: choice.spoken) {
            ListRow(choice.player.name, detail: choice.game, mine: choice.picked) {
                Face(player: choice.player)
            } figures: {
                RowFigures(choice.option.top.text)
                ScoreText(choice.option.exp.text, .projected, role: .detailFigure)
            }
        }
    }

    /// What the pick is worth, and what else to know about it.
    @ViewBuilder private var edge: some View {
        let odds = slice.odds.n.map { abs($0) >= 0.0005 } ?? false
        let items = [
            slice.points.isNone ? nil : StatItem("Projected edge", slice.points.text, unit: "pts"), odds ? StatItem("Win odds", slice.odds.text, tone: Tone.of(slice.odds.n ?? 0, edge: 0)) : nil,
        ].compactMap { $0 }
        if !items.isEmpty || slice.why != nil {
            Panel {
                VStack(alignment: .leading, spacing: 12) {
                    if !items.isEmpty { StatCells(items) }
                    if let why = slice.why { Text(why).textRole(.prose).fixedSize(horizontal: false, vertical: true) }
                }
            }
        }
        if let tip = slice.tip { Banner(tip, icon: .tip).onPage() }
    }

    @ViewBuilder private func ranges(_ players: [StartSitPlayer]) -> some View {
        if players.count > 1 {
            let facing = players.count == 2 && !size.isAccessibilitySize
            Panel("Floor and Ceiling") {
                HStack(spacing: Card.seam) {
                    ForEach(Array(players.enumerated()), id: \.offset) { index, player in
                        Text(player.player.short).textRole(.pill).lineLimit(1).minimumScaleFactor(0.7).padding(.horizontal, facing ? 10 : 0)
                            .frame(maxWidth: .infinity, alignment: !facing ? .center : index == 0 ? .leading : .trailing)
                    }
                }
                .padding(.vertical, 4)
                .accessibilityHidden(true)
                Comparison(
                    [
                        row("Ceiling", players, \.ceiling), row("Floor", players, \.floor), row("Boom", players, \.boom), row("Bust", players, \.bust, less: true),
                        row("Odds to play", players, \.play),
                    ], names: players.map(\.player.name))
            }
        }
    }

    /// The best is marked only where one is better than the rest.
    private func row(_ label: String, _ players: [StartSitPlayer], _ figure: KeyPath<StartSitPlayer, Slices.Figure>, less: Bool = false) -> ComparisonRow {
        let figures = players.map { $0[keyPath: figure] }, values = figures.map { $0.n ?? 0 }
        let best = less ? values.min() : values.max()
        let one = values.filter { $0 == best }.count == 1 && Set(figures.map(\.text)).count > 1
        return ComparisonRow(label, figures.map(\.text), best: one ? values.firstIndex { $0 == best } : nil)
    }
}

/// One of two, with his odds as the figure. What he is projected for gives way first.
private struct ChoiceHalf: View {
    let choice: Choice
    @Environment(\.trails) private var trails

    var body: some View {
        Outward {
            Face(player: choice.player, size: 36)
            Text(choice.player.name).textRole(.compact, weight: .semibold).lineLimit(2).minimumScaleFactor(0.85)
        }
        .frame(minHeight: 40)
        Text(choice.option.top.text).textRole(.score).contentTransition(.numericText()).lineLimit(1).minimumScaleFactor(0.6).padding(.top, 4)
        Text("to score most").textRole(.detail).foregroundStyle(Ink.detail)
        ViewThatFits(in: .horizontal) {
            Outward { game; Spacer(minLength: 4); projected }
            VStack(alignment: trails ? .trailing : .leading, spacing: 0) { game; projected }
        }
        .foregroundStyle(Ink.detail)
        .padding(.top, 10)
    }

    private var game: some View { Text(choice.game).textRole(.detail).lineLimit(1) }
    private var projected: some View { Text(choice.option.exp.text).textRole(.detailFigure).lineLimit(1) }
}
