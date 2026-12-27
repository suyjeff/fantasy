import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Where everyone stands: the ranking, the standings and the race for the playoffs.
struct LeagueScreen: View {
    let league: League
    @Environment(AppModel.self) private var app

    var body: some View {
        let part = app.trail.part(of: .league) ?? .power
        PartedTab(tab: .league, part: part) {
            switch part {
            case .standings: StandingsPart(league: league)
            case .playoffs: RacePart(league: league)
            default: PowerPart(league: league)
            }
        }
    }
}

// ---------- Power ----------

private struct PowerPart: View {
    let league: League
    @Environment(AppModel.self) private var app
    @State private var ranking = LeagueWords.Ranking.power

    var body: some View {
        Asked(league, about: .part(.power)) {
            try await league.ask(.power)
        } content: { slice in
            if let hold = slice.hold {
                EmptyState("Week \(hold.week) Power Rank", icon: .lock, detail: [hold.drops, hold.in].compactMap { $0 }.joined(separator: " · "))
            } else {
                PartPage(league: league) { page(slice) }
            }
        }
    }

    @ViewBuilder private func page(_ slice: PowerSlice) -> some View {
        PageHead {
            FilterRow {
                OptionMenu("Ranked by", selection: $ranking, options: LeagueWords.rankings(slice).map { .init($0, $0.title, detail: $0.key) })
                if let week = slice.week { Button("Watch Week \(week)'s Reveal") { app.reveal = RevealShown(week: week, seen: false) }.contentAction() }
            }
            Text(ranking.key).detailed()
        }
        Panel {
            VStack(spacing: 0) {
                ForEach(LeagueWords.ranked(slice, by: ranking), id: \.line.team.id) { row in
                    TeamLine(
                        place: row.place, team: row.line.team, detail: LeagueWords.detail(row.line.record, row.line.status),
                        said: ["\(ranking.title) \(row.figure.text)", row.move.flatMap { $0 == 0 ? nil : "\($0 > 0 ? "up" : "down") \(abs($0))" }]
                    ) {
                        RowFigures(row.figure.text)
                        if let move = row.move, move != 0 { Text("\(move > 0 ? "▲" : "▼")\(abs(move))").textRole(.detailFigure).toned(move > 0 ? .pos : .neg) }
                    }
                    .padding(.vertical, 8)
                }
            }
            .motion(.settle, value: ranking)
        }
    }
}

// ---------- Standings ----------

private struct StandingsPart: View {
    let league: League
    @State private var picked = LeagueWords.Column.playoffs

    var body: some View {
        Asked(league, about: .part(.standings)) {
            try await league.ask(.standings)
        } content: { slice in
            PartPage(league: league) { page(slice) }
        }
    }

    private func page(_ slice: StandingsSlice) -> some View {
        let columns = LeagueWords.columns(slice)
        let column = columns.contains(picked) ? picked : columns.first ?? .pf
        return Panel {
            OptionMenu("Show", selection: Binding { column } set: { picked = $0 }, options: columns.map { .init($0, $0.title, detail: $0.key) })
            if let key = column.key { Text(key).detailed() }
            VStack(spacing: 0) {
                ForEach(slice.rows, id: \.team.id) { row in
                    let figure = column.figure(row)
                    TeamLine(
                        place: row.seed, team: row.team, detail: LeagueWords.detail(row.record, row.streak.isEmpty ? nil : row.streak),
                        said: ["\(column.title.lowercased()) \(Spoken.figure(figure))"]
                    ) { RowFigures(figure) }
                    .padding(.vertical, 8)
                    if row.seed == slice.cut { PlayoffLine() }
                }
            }
        }
    }
}

/// Between the last team in and the first one out.
struct PlayoffLine: View {
    var body: some View {
        HStack(spacing: 8) {
            rule
            Text("Playoffs").textRole(.tag).toned(.accent)
            rule
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Playoff line")
        .accessibilityAddTraits(.isStaticText)
    }

    private var rule: some View { Rectangle().toned(.accent).frame(height: 1) }
}
