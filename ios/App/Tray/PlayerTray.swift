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
            TrayPage(slice.player.name, shows: .player(slice.player.id)) { PlayerPage(slice: slice) }
        }
        .task {
            // Without it he is shown all the same.
            if (try? await league.readNews([id])) != nil, !Task.isCancelled { read += 1 }
        }
    }
}

private struct PlayerPage: View {
    let slice: PlayerSlice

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
            if let score = slice.score {
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 10) {
                        ScoreText(score, role: .heroScore)
                        GameStateTag(score.kind.drawn, clock: slice.clock)
                    }
                    ForEach(beneath, id: \.0) { label, value in LabeledContent(label, value: value) }
                }
            }
            if let line = slice.read { Reasons([Reason(line)]) }
        }
        .labeledContentStyle(.figure)
        if !slice.line.isEmpty {
            Panel("Week \(slice.week)") { StatGrid(slice.line.map { StatItem($0.label, $0.text) }) }
        }
        if !weeks.isEmpty { Panel("Points by Week") { WeekBars("Points by week", weeks) } }
        Panel("Season") {
            StatGrid([
                StatItem("Weeks ahead", slice.perWeek.text, unit: "pts/wk", note: slice.posRank.map { .plain($0) }),
                StatItem("So far", slice.ppg.text, unit: "pts/gm"),
            ])
        }
        if let owner = slice.owner {
            Panel("Team") {
                Opens(.team(owner.id), said: Spoken.sentence([owner.name, owner.owner])) {
                    HStack(spacing: 10) {
                        Crest(team: owner)
                        Text(owner.name).textRole(.rowName)
                    }
                }
            }
        }
        if !slice.notes.isEmpty { Panel("Notes") { Reasons(slice.notes.map { Reason($0) }) } }
        if !slice.news.isEmpty { Panel("News") { Lines(slice.news) { NewsRow(news: $0) } } }
    }

    private var game: String? { slice.game.map { game in slice.day.map { "\(game) · \($0)" } ?? game } }

    /// What stands beside his figure: where he's heading, what was projected, Sleeper's when it is a point or more off
    /// ours, and yours when you have one.
    private var beneath: [(String, String)] {
        var out: [(String, String)] = []
        if let heading = slice.heading, !heading.isNone { out.append(("Heading for", heading.text)) }
        if let score = slice.score, score.kind != .proj, !slice.proj.ours.isNone { out.append(("Projected", slice.proj.ours.text)) }
        if let ours = slice.proj.ours.n, let theirs = slice.proj.sleeper.n, abs(ours - theirs) >= 1 { out.append(("Sleeper", slice.proj.sleeper.text)) }
        if let yours = slice.yours, yours.pct != 0 { out.append(("Your read", yours.proj.text)) }
        return out
    }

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
