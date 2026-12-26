import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// One player: his week as one large figure, a line on him, his season and his news.
struct PlayerTray: View {
    let id: PlayerID
    let league: League
    /// Goes up once his news has been read, to ask again.
    @State private var read = 0

    var body: some View {
        Asked(league, about: .player(id), again: read) {
            try await league.ask(.player, PlayerArg(id))
        } content: { slice in
            TrayPage(slice.player.name, shows: .player(slice.player.id)) { PlayerPage(slice: slice, league: league) }
        }
        .task {
            // Without it he is shown all the same.
            if (try? await league.readNews([id])) != nil, !Task.isCancelled { read += 1 }
        }
    }
}

private struct PlayerPage: View {
    let slice: PlayerSlice
    let league: League
    /// The week a finger is on in the chart, or was last.
    @State private var picked: Int?
    @Environment(AppModel.self) private var app

    var body: some View {
        Panel {
            Beside(spacing: 12) {
                Face(player: slice.player, size: 56)
                VStack(alignment: .leading, spacing: 4) {
                    Beside(spacing: 6) {
                        PosTag(slice.player.pos)
                        if let status = slice.status ?? slice.player.injury { Tag(status, tone: slice.player.out ? .neg : .warn) }
                        Text(slice.player.unit ? slice.standing : [slice.player.nfl, slice.standing].compactMap { $0 }.joined(separator: " · ")).detailed()
                    }
                    if let game { Text(game).detailed().accessibilityLabel(WeekWords.spoken(game: game).replacingOccurrences(of: " · ", with: ", ")) }
                }
            }
            // One element, so the initials in place of his picture are part of something that is read out.
            .accessibilityElement(children: .combine)
            VStack(alignment: .leading, spacing: 4) {
                if let score = slice.score {
                    HStack(spacing: 10) {
                        ScoreText(score, role: .heroScore)
                        GameStateTag(score.kind.drawn, clock: slice.clock)
                    }
                }
                ForEach(PlayerWords.beneath(slice), id: \.label) { LabeledContent($0.label, value: $0.value) }
            }
            if let line = slice.read { Reasons([Reason(line)]) }
        }
        .labeledContentStyle(.figure)
        if !slice.line.isEmpty {
            Panel("Week \(slice.week)") { StatGrid(slice.line.map { StatItem($0.label, $0.text) }) }
        }
        if let yours = slice.yours, PlayerWords.readable(slice) { YourReadPanel(slice: slice, yours: yours, league: league) }
        if let last = weeks.last {
            Panel("Points by Week") {
                let shown = weeks.first { $0.week == picked } ?? last
                Beside {
                    Text(slice.weeks.first { $0.week == shown.week }.map(PlayerWords.week) ?? "").detailed()
                    ScoredVs(scored: Figures.points(shown.value), projected: shown.projected.map { Figures.points($0) })
                }
                .accessibilityElement(children: .combine)
                WeekBars("Points by week", weeks, picked: $picked)
            }
        }
        Panel("Season") {
            StatGrid([
                StatItem("Weeks ahead", slice.perWeek.text, unit: "pts/wk", note: slice.posRank.map { .plain($0) }),
                StatItem("So far", slice.ppg.text, unit: "pts/gm"),
            ])
        }
        if slice.owner == nil {
            Panel("Waivers") {
                Onward("What to Bid", to: .waiver(slice.player.id), said: "What to bid on \(slice.player.name)")
            }
        }
        if let owner = slice.owner {
            Panel("Team") {
                Opens(.team(owner.id), said: Spoken.sentence([owner.name, owner.owner])) {
                    HStack(spacing: 10) {
                        Crest(team: owner)
                        Text(owner.name).textRole(.rowName)
                    }
                }
                if let me = app.me, owner.id != me.id {
                    Button("Trade for \(slice.player.short)") {
                        app.build(DealArg(teams: [me.id, owner.id], moves: [.init(slice.player.id, from: owner.id, to: me.id)]))
                    }
                    .contentAction()
                }
            }
        }
        if !slice.notes.isEmpty { Panel("Notes") { Reasons(slice.notes.map { Reason($0) }) } }
        if !slice.news.isEmpty { Panel("News") { Lines(slice.news) { NewsRow(news: $0) } } }
    }

    private var game: String? { slice.game.map { game in slice.day.map { "\(game) · \($0)" } ?? game } }

    private var weeks: [WeekValue] {
        slice.weeks.compactMap { week in week.actual.map { WeekValue(week: week.week, value: $0, projected: week.projected) } }
    }
}

private struct NewsRow: View {
    let news: NewsLine

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(news.headline).textRole(.rowName)
            if !news.text.isEmpty { Text(news.text).textRole(.rowDetail) }
            Text("\(news.source) · \(news.at.date.formatted(.dateTime.month(.abbreviated).day()))").detailed()
        }
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
