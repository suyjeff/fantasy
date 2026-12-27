import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Everyone you have: how each has scored, what he is worth from here, and what is new about him.
struct RosterPart: View {
    let league: League
    @State private var read = 0

    var body: some View {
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
        if let summary = slice.summary { Panel { Text(summary).textRole(.prose).fixedSize(horizontal: false, vertical: true) } }
        let news = TeamWords.news(slice.rows)
        if !news.isEmpty {
            Panel("New Today") {
                Lines(news) { row in
                    PlayerLine(row.player, detail: nil, note: row.news?.headline, said: [row.news?.headline ?? "has news"]) {}
                }
            }
        }
        list("Starters", slice.rows.filter(\.starting), key: true)
        list("Bench", slice.rows.filter { !$0.starting }, key: false)
        if !slice.strengths.isEmpty || !slice.weaknesses.isEmpty {
            Panel("Strengths and Weaknesses") { Reasons((slice.strengths + slice.weaknesses).map { Reason($0) }) }
        }
    }

    @ViewBuilder private func list(_ title: String, _ rows: [RosterLine], key: Bool) -> some View {
        if !rows.isEmpty {
            Panel(title) {
                if key { Text("Points a week from here, and how many over a waiver pickup").detailed() }
                Lines(rows) { RosterRow(row: $0) }
            }
        }
    }
}

private struct RosterRow: View {
    let row: RosterLine
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        PlayerLine(
            row.player, tag: row.slot, detail: TeamWords.detail(row), note: row.note.map { $0.label ?? $0.text },
            said: [
                Spoken.position(row.slot), TeamWords.detail(row), row.perWeek.isNone ? nil : "\(row.perWeek.text) points a week",
                row.value.isNone ? nil : "\(Spoken.figure(row.value.text)) over a pickup", row.note.map { $0.label ?? $0.text },
            ]
        ) {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                if weeks.count > 1, !size.isAccessibilitySize { Sparkline("Points by week", weeks).alignmentGuide(.firstTextBaseline) { $0[VerticalAlignment.center] } }
                VStack(alignment: size.isAccessibilitySize ? .leading : .trailing, spacing: 4) {
                    ScoreText(row.perWeek.text, .projected)
                    Text(row.value.text).textRole(.detailFigure).foregroundStyle(Color.ink(.detail))
                }
            }
        }
    }

    private var weeks: [WeekValue] { row.trend.enumerated().compactMap { index, points in points.map { WeekValue(week: index + 1, value: $0) } } }
}
