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

/// A team in a list: its place, its name with a line under it, and a figure, opening its tray.
struct TeamLine<Trailing: View>: View {
    let place: Int?
    let team: TeamRef
    let detail: String
    let said: [String?]
    @ViewBuilder let figures: Trailing
    @Environment(\.dynamicTypeSize) private var size
    @ScaledMetric(relativeTo: .body) private var places = 26.0

    var body: some View {
        Opens(.team(team.id), said: Spoken.sentence([place.map(Figures.place), team.name, team.mine ? "your team" : nil, detail.replacingOccurrences(of: " · ", with: ", ")] + said)) {
            Beside {
                HStack(spacing: 10) {
                    if let place { Text("\(place)").textRole(.rowFigure).foregroundStyle(Color.ink(.detail)).frame(minWidth: places, alignment: .trailing) }
                    Crest(team: team, size: 36)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(team.name).textRole(.rowName)
                        HStack(spacing: 6) {
                            if team.mine { Tag("You", tone: .accent) }
                            Text(detail).detailed()
                        }
                    }
                }
                if !size.isAccessibilitySize { Spacer(minLength: 0) }
                VStack(alignment: size.isAccessibilitySize ? .leading : .trailing, spacing: 2) { figures }
                    .fixedSize(horizontal: !size.isAccessibilitySize, vertical: false)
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

    private func page(_ slice: PowerSlice) -> some View {
        Panel {
            OptionMenu("Ranked by", selection: $ranking, options: LeagueWords.rankings(slice).map { .init($0, $0.title, detail: $0.key) })
            Text(ranking.key).detailed()
            if let week = slice.week { Button("Watch Week \(week)'s Reveal") { app.reveal = RevealShown(week: week, seen: false) }.contentAction() }
            VStack(spacing: 0) {
                ForEach(LeagueWords.ranked(slice, by: ranking), id: \.line.team.id) { row in
                    VStack(spacing: 0) {
                        TeamLine(
                            place: row.place, team: row.line.team, detail: LeagueWords.detail(row.line.record, row.line.status),
                            said: ["\(ranking.title) \(row.figure.text)", row.move.flatMap { $0 == 0 ? nil : "\($0 > 0 ? "up" : "down") \(abs($0))" }]
                        ) {
                            Text(row.figure.text).textRole(.rowFigure).lineLimit(1)
                            if let move = row.move, move != 0 { Text("\(move > 0 ? "▲" : "▼")\(abs(move))").textRole(.detailFigure).toned(move > 0 ? .pos : .neg) }
                        }
                        .padding(.vertical, 6)
                        Divider()
                    }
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
                    ) { Text(figure).textRole(.rowFigure).lineLimit(1) }
                    .padding(.vertical, 6)
                    if row.seed == slice.cut { PlayoffLine() } else { Divider() }
                }
            }
        }
    }
}

/// Between the last team in and the first one out.
private struct PlayoffLine: View {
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
