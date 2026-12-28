import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// One team: its record and where that puts it, its next game, who is on it, what holds it up and back, and its season.
struct TeamTray: View {
    let id: TeamID
    let league: League
    @Environment(AppModel.self) private var app

    var body: some View {
        Asked(league, about: .team(id)) {
            try await league.ask(.team, TeamArg(id))
        } content: { slice in
            TrayPage(slice.team.name, shows: .team(slice.team.id), named: true) { TeamPage(slice: slice) }
                .toolbar {
                    if let me = app.me, me.id != slice.team.id {
                        ToolbarItem(placement: .topBarTrailing) {
                            Button { app.build(DealArg(teams: [me.id, slice.team.id])) } label: { TradeLabel() }.accessibilityLabel("Trade with \(slice.team.name)")
                        }
                    }
                }
        }
    }
}

private struct TeamPage: View {
    let slice: TeamSlice

    var body: some View {
        // Yours is filled, as it is everywhere.
        if slice.team.mine { HeroBlock { head } } else { Panel { head } }
        if let next = slice.next {
            Panel("Week \(next.week) Matchup") { TeamLine(team: next.opponent, detail: next.opponent.owner, said: [toWin(next.win)]) { odds(next.win) } }
        }
        roster("Starters", slice.roster.filter(\.starting))
        roster("Bench", slice.roster.filter { !$0.starting })
        let players = slice.roster.map(\.player)
        FactPanel(title: "Strengths", badge: .init(.strength, .pos), facts: slice.strengths, players: players)
        FactPanel(title: "Weaknesses", badge: .init(.weakness, .neg), facts: slice.weaknesses, players: players)
        if !slice.playoffs.isNone, !slice.ahead.isEmpty { Onward("Playoff Paths", to: .paths(slice.team.id)) }
        let ahead = slice.ahead.filter { $0.opponent != nil && $0.week != slice.next?.week }
        if !ahead.isEmpty {
            Panel("Remaining Schedule") {
                Text("to beat")
            } content: {
                Lines(ahead) { week in
                    if let opponent = week.opponent {
                        TeamLine(team: opponent, detail: "Week \(week.week)", said: [toWin(week.win)]) { if !week.win.isNone { RowFigures(week.win.text) } }
                    }
                }
            }
        }
        let played = slice.weeks.filter { $0.opponent != nil }
        if !played.isEmpty {
            Panel("Results") {
                if let streak = LeagueWords.streak(slice.streak) { Text(streak.prefix(1).uppercased() + streak.dropFirst()) }
            } content: {
                Lines(Array(played.reversed())) { result($0) }
            }
        }
    }

    // ---------- Who it is ----------

    @ViewBuilder private var head: some View {
        let (seed, status) = (slice.seed.map { "\(Figures.place($0)) seed" }, slice.status.map(LeagueWords.status))
        Identity(name: slice.team.name, lines: [slice.team.owner], said: [slice.team.mine ? "your team" : nil, slice.team.owner]) {
            Crest(team: slice.team, size: 88).dynamicTypeSize(...DynamicTypeSize.large)
        } marks: {
            if seed != nil || status != nil {
                Beside(spacing: 6) {
                    if let seed { Pill(seed) }
                    if let status {
                        let isOut = ["Missed", "Eliminated"].contains(slice.status), isIn = slice.status == "Clinched"
                        Pill(status, tone: isIn ? .pos : isOut ? .neg : .neutral, icon: isIn ? .helps : isOut ? .hurts : nil)
                    }
                }
            }
        }
        VStack(spacing: Card.seam) {
            StatCells([
                StatItem("Record", slice.record),
                StatItem(
                    "Power Rank", slice.powerRank.map(Figures.place) ?? "–", note: slice.hold.map { .plain($0.drops) },
                    said: slice.powerRank.map { "Power Rank, \(Figures.place($0)) of \(slice.teams)" }),
                StatItem("Pts/wk", slice.ppg.text),
            ])
            let chances = [slice.playoffs.isNone ? nil : StatItem("Playoff odds", slice.playoffs.text), slice.title.isNone ? nil : StatItem("Title odds", slice.title.text)].compactMap { $0 }
            if !chances.isEmpty { StatCells(chances) }
        }
        .padding(.top, 18)
    }

    // ---------- Its lists ----------

    @ViewBuilder private func roster(_ title: String, _ rows: [TeamSlice.RosterRow]) -> some View {
        if !rows.isEmpty {
            Panel(title) {
                Text("this week")
            } content: {
                Lines(rows) { row in
                    let slot = row.starting ? TeamWords.slot(row.slot) : nil
                    let detail = [slot, row.posRank ?? row.player.pos].compactMap { $0 }.joined(separator: ", ")
                    PlayerLine(row.player, detail: detail, said: [slot, row.posRank, row.score.value.isNone ? nil : row.score.spoken]) {
                        ScoreText(row.score)
                    }
                }
            }
        }
    }

    private func result(_ week: TeamSlice.PlayedWeek) -> some View {
        let word = week.result.map { $0 == .win ? "won" : $0 == .loss ? "lost" : "tied" }
        let score = "\(week.pts.text)–\(week.oppPts.text)"
        return Group {
            if let opponent = week.opponent {
                TeamLine(team: opponent, detail: ["Week \(week.week)", word].compactMap { $0 }.joined(separator: ", "), said: [score]) {
                    RowFigures(score, tone: week.result == .win ? .pos : week.result == .loss ? .neg : .neutral)
                }
            }
        }
    }

    private func toWin(_ win: Slices.Figure) -> String? { win.isNone ? nil : "\(Spoken.figure(win.text)) to beat them" }
    @ViewBuilder private func odds(_ win: Slices.Figure) -> some View { if !win.isNone { RowFigures(win.text, unit: "to beat") } }
}
