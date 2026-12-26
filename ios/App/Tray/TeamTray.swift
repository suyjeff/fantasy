import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// One team: where it stands, what holds it up and back, who is on it, and its season.
struct TeamTray: View {
    let id: TeamID
    let league: League

    var body: some View {
        Asked(league, about: .team(id)) {
            try await league.ask(.team, TeamArg(id))
        } content: { slice in
            TrayPage(slice.team.name, shows: .team(slice.team.id)) { TeamPage(slice: slice) }
        }
    }
}

private struct TeamPage: View {
    let slice: TeamSlice

    var body: some View {
        Panel {
            HStack(spacing: 12) {
                Crest(team: slice.team, size: 48)
                VStack(alignment: .leading, spacing: 2) {
                    Text(slice.team.owner).textRole(.rowName)
                    Text([slice.record, slice.seed.map { "Seed \($0)" }, slice.streak.isEmpty ? nil : slice.streak, slice.status].compactMap { $0 }.joined(separator: " · "))
                        .detailed()
                }
            }
            StatGrid(stats)
            if let summary = slice.summary { Text(summary).textRole(.rowDetail).fixedSize(horizontal: false, vertical: true) }
        }
        if let next = slice.next {
            Panel("Week \(next.week)") { game(week: nil, next.opponent, figure: next.win.isNone ? nil : next.win.text, said: "to win") }
        }
        if !slice.strengths.isEmpty || !slice.weaknesses.isEmpty {
            Panel("Strengths and Weaknesses") { Reasons((slice.strengths + slice.weaknesses).map(reason)) }
        }
        Panel("Roster") { Lines(slice.roster) { row(of: $0) } }
        if !slice.ahead.isEmpty {
            Panel("Ahead") {
                Lines(slice.ahead) { week in
                    if let opponent = week.opponent { game(week: week.week, opponent, figure: week.win.isNone ? nil : week.win.text, said: "to win") }
                }
            }
        }
        if !slice.weeks.isEmpty {
            Panel("Results") {
                Lines(Array(slice.weeks.reversed())) { week in
                    if let opponent = week.opponent {
                        game(week: week.week, opponent, figure: [week.result?.rawValue, "\(week.pts.text)–\(week.oppPts.text)"].compactMap { $0 }.joined(separator: " "), said: "")
                    }
                }
            }
        }
    }

    private var stats: [StatItem] {
        let rank = slice.hold.map { StatItem("Power Rank", "–", note: .plain($0.drops)) }
            ?? StatItem("Power Rank", slice.powerRank.map { "\($0)" } ?? "–", unit: "of \(slice.teams)")
        return [
            rank, StatItem("Scoring", slice.ppg.text, unit: "pts/wk"),
            StatItem("Playoffs", slice.playoffs.text, share: slice.playoffs.n), StatItem("Title", slice.title.text, share: slice.title.n),
        ]
    }

    private func reason(_ fact: Fact) -> Reason {
        let unit = fact.unit == .rank ? "" : " \(fact.unit.rawValue)"
        return Reason([fact.value.text + unit, fact.detail].filter { !$0.isEmpty }.joined(separator: " · "), fact.good ? .pos : .neg, claim: fact.label)
    }

    private func row(of row: TeamSlice.RosterRow) -> some View {
        PlayerLine(row.player, tag: row.slot, detail: row.posRank, said: [row.posRank, "\(Spoken.figure(row.week.text)) projected this week"]) {
            ScoreText(row.week.text, .projected)
        }
    }

    private func game(week: Int?, _ opponent: TeamRef, figure: String?, said: String) -> some View {
        Opens(
            .team(opponent.id),
            said: Spoken.sentence([week.map { "Week \($0)" }, "against \(opponent.name)", figure.map { "\(Spoken.figure($0)) \(said)".trimmingCharacters(in: .whitespaces) }])
        ) {
            Beside {
                HStack(spacing: 10) {
                    Crest(team: opponent)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(opponent.name).textRole(.rowName)
                        if let week { Text("Week \(week)").detailed() }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if let figure { Text(figure).textRole(.rowFigure).lineLimit(1).minimumScaleFactor(0.6) }
            }
        }
    }
}
