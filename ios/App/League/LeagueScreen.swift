import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Where everyone stands: the ranking, the standings with everyone's odds, and the bracket. Picking results is a page the
/// standings lead to.
struct LeagueScreen: View {
    let league: League
    @Environment(AppModel.self) private var app
    /// The last picks there were, which the page keeps as it leaves.
    @State private var had: WhatIfArg?
    // What each page is set to show, here so that it stands while another is up.
    @State private var ranking = LeagueWords.Ranking.power
    @State private var standings: LeagueWords.Shown?

    var body: some View {
        let part = app.trail.part(of: .league) ?? .power
        NavigationStack {
            PartedTab(tab: .league, part: part) {
                switch part {
                case .standings: StandingsPart(league: league, picked: $standings)
                case .playoffs: BracketPart(league: league)
                default: PowerPart(league: league, ranking: $ranking)
                }
            }
            .toolbarVisibility(.hidden, for: .navigationBar)
            .navigationTitle(part.title)
            .navigationDestination(isPresented: Binding { part == .standings && app.whatIf != nil } set: { if !$0 { app.whatIf = nil } }) {
                ScenariosPage(league: league, arg: app.whatIf ?? had ?? WhatIfArg())
            }
        }
        .onChange(of: app.whatIf, initial: true) { _, new in if let new { had = new } }
    }
}

private struct PowerPart: View {
    let league: League
    @Binding var ranking: LeagueWords.Ranking

    var body: some View {
        Asked(league, about: .part(.power)) {
            try await league.ask(.power)
        } content: { slice in
            if let hold = slice.hold {
                EmptyState("Week \(hold.week) Power Rank", icon: .clock, detail: "Out \(hold.drops)")
            } else {
                PartPage(league: league) { page(slice) }
            }
        }
    }

    @ViewBuilder private func page(_ slice: PowerSlice) -> some View {
        // The next one, while this is still the last.
        if let next = league.week?.slice.reveal.hold, next.week != slice.week { RevealTime(title: "Week \(next.week) Power Rank", drops: next.drops) }
        let rankings = LeagueWords.rankings(slice)
        Panel(slice.week.map { "After Week \($0)" } ?? "Before Week 1") {
            if rankings.count > 1 {
                OptionMenu("Ranked by", selection: $ranking, options: rankings.map { .init($0, $0.title, detail: $0.key) }, look: .words)
            } else {
                Text(ranking.title)
            }
        } content: {
            VStack(spacing: 0) {
                ForEach(LeagueWords.ranked(slice, by: ranking), id: \.line.team.id) { row in
                    TeamLine(
                        place: row.place, team: row.line.team, detail: LeagueWords.detail(row.line.record, row.line.status),
                        said: ["\(ranking.title.lowercased()) \(row.figure.text)", row.move.flatMap { $0 == 0 ? nil : WhatIfWords.spoken(change: $0) }]
                    ) { RowFigures(row.figure.text) }
                }
            }
            .motion(.settle, value: ranking)
        }
        ScoreBreakdown(slice.rows.map { ($0.team, $0.parts) })
    }
}

/// What one team's score is made of: each part against the league's average, with how much of the score it is.
struct ScoreBreakdown: View {
    private let teams: [(team: TeamRef, parts: [PowerLine.Part])]
    @State private var picked: TeamID?

    /// Yours is there first.
    init(_ teams: [(TeamRef, [PowerLine.Part])]) { self.teams = teams.map { (team: $0.0, parts: $0.1) } }

    var body: some View {
        if let shown = teams.first(where: { $0.team.id == picked }) ?? teams.first(where: \.team.mine) ?? teams.first, !shown.parts.isEmpty {
            Panel("Score Breakdown") {
                OptionMenu("Team", selection: Binding { shown.team.id } set: { picked = $0 }, options: teams.map { .init($0.team.id, $0.team.name) }, look: .words)
            } content: {
                VStack(alignment: .leading, spacing: 14) {
                    ForEach(shown.parts, id: \.key) { PartRow(part: $0) }
                    Footnote("Each bar starts at the league’s average. The score is the odds to beat an average team.")
                }
                .padding(.top, 4)
                .motion(.settle, value: shown.team.id)
            }
        }
    }
}

/// One part: its name and where it puts the team, over a bar that goes from the average outward.
private struct PartRow: View {
    let part: PowerLine.Part

    var body: some View {
        let standing = LeagueWords.standing(part), share = LeagueWords.share(part)
        VStack(alignment: .leading, spacing: 7) {
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    name
                    Text(share).detailed()
                    Spacer(minLength: 8)
                    words(standing)
                }
                .lineLimit(1)
                VStack(alignment: .leading, spacing: 2) {
                    name
                    words(standing)
                }
            }
            bar
        }
        .said(Spoken.sentence([RevealWords.short(part.key), standing, share]))
    }

    private var name: some View { Text(RevealWords.short(part.key)).textRole(.body) }
    private func words(_ standing: String) -> some View { Text(standing).textRole(.label).toned(tone, neutral: .detail) }
    private var tone: Tone { .of(part.value) }

    /// Full at two and a half deviations, which few teams reach.
    private var bar: some View {
        GeometryReader { space in
            let half = space.size.width / 2, long = half * min(1, abs(part.value) / 2.5)
            Capsule().fill(Ink.words.opacity(0.1))
            Capsule().fill(tone.ink ?? .detail).frame(width: max(8, long + 4)).offset(x: part.value < 0 ? half - long : half - 4)
            Capsule().fill(Ink.words).frame(width: 2, height: 14).offset(x: half - 1, y: -3)
        }
        .frame(height: 8)
        .padding(.vertical, 3)
    }
}
