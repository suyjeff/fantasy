import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Everyone you have: what holds the team up and back, what is new, and what each player is worth.
struct RosterPart: View {
    let league: League
    @State private var read = 0
    @State private var measure = TeamWords.Measure.perWeek

    var body: some View {
        // `Asked` says why.
        let _ = measure
        Asked(league, about: .part(.roster), again: read) {
            try await league.ask(.roster)
        } content: { slice in
            PartPage(league: league) { page(slice) }
                .task {
                    // Their headlines, which nothing here waits for.
                    if (try? await league.readNews(slice.rows.map(\.player.id))) != nil, !Task.isCancelled { read += 1 }
                }
        }
    }

    @ViewBuilder private func page(_ slice: RosterSlice) -> some View {
        let players = slice.rows.map(\.player)
        FactPanel(title: "Strengths", facts: slice.strengths, players: players)
        FactPanel(title: "Weaknesses", facts: slice.weaknesses, players: players)
        let news = TeamWords.news(slice.rows)
        if !news.isEmpty {
            Panel("Player News") {
                Lines(news) { row in PlayerLine(row.player, detail: row.posRank, note: row.news?.headline, said: [row.news?.headline]) {} }
            }
        }
        list("Starters", slice.rows.filter(\.starting))
        list("Bench", slice.rows.filter { !$0.starting })
    }

    @ViewBuilder private func list(_ title: String, _ rows: [RosterLine]) -> some View {
        if !rows.isEmpty {
            Panel(title) {
                OptionMenu("Figures", selection: $measure, options: TeamWords.Measure.allCases.map { .init($0, $0.rawValue) }, look: .words)
            } content: {
                Lines(rows) { RosterRow(row: $0, measure: measure) }
            }
        }
    }
}

private struct RosterRow: View {
    let row: RosterLine
    let measure: TeamWords.Measure

    var body: some View {
        let note = row.note.map { $0.label ?? $0.text }
        PlayerLine(
            row.player, detail: TeamWords.detail(row), note: note,
            said: [
                TeamWords.detail(row), row.perWeek.isNone ? nil : "\(row.perWeek.text) points a week", row.value.isNone ? nil : "\(Spoken.figure(row.value.text)) over a free agent",
                measure == .week && !row.week.ours.isNone ? "projected \(row.week.ours.text) this week" : nil, note,
            ]
        ) {
            let figure = measure.of(row)
            switch measure {
            case .perWeek: RowFigures(figure.text)
            case .value: RowFigures(figure.text, tone: Tone.of(figure.n ?? 0, edge: 0.05))
            case .week: ScoreText(figure.text, .projected)
            }
        }
    }
}

/// What holds a team up, or back, each beside the players behind it.
struct FactPanel: View {
    let title: String
    let facts: [Fact]
    let players: [PlayerRef]

    var body: some View {
        if !facts.isEmpty {
            Panel(title) {
                if facts.contains(where: { $0.unit == .perWeek }) { Text("pts/wk").accessibilityHidden(true) }
            } content: {
                Lines(facts) { row($0) }
            }
        }
    }

    private func row(_ fact: Fact) -> some View {
        let tone: Tone = fact.good ? .pos : .neg
        let unit = switch fact.unit { case .perWeek: "points a week"; case .wins: "wins"; case .rank: String?.none }
        return ListRow(fact.label, detail: TeamWords.about(fact)) {
            FactPicture(fact: fact, players: fact.players.compactMap { id in players.first { $0.id == id } }).grows()
        } figures: {
            if fact.unit == .rank { Pill(fact.value.text.capitalized, tone: tone) } else { RowFigures(fact.value.text, unit: fact.unit == .perWeek ? nil : fact.unit.rawValue, tone: tone) }
        }
        .said(Spoken.sentence([fact.label, [Spoken.figure(fact.value.text), unit].compactMap { $0 }.joined(separator: " "), fact.detail]))
    }
}

/// The first two behind it as one picture, or an icon where it is nobody's doing. All as wide as two, so the names line up.
private struct FactPicture: View {
    let fact: Fact
    let players: [PlayerRef]
    @ScaledMetric(relativeTo: .body) private var width = 47.0

    var body: some View {
        Group {
            switch players.count {
            case 0: IconDisc(fact.key == "luck" ? .dice : fact.key == "schedule" ? .calendar : fact.key == "efficiency" ? .team : .info)
            case 1: Face(player: players[0], size: 36, marked: false)
            default: Overlapped(Array(players.prefix(2))) { Face(player: $0, size: 28, marked: false) }
            }
        }
        .frame(minWidth: width, alignment: .leading)
    }
}
