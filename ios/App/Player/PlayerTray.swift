import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// One player, in his NFL team's colour: his week, his season so far, the weeks ahead, and what is new about him.
struct PlayerTray: View {
    let id: PlayerID
    let league: League
    /// Goes up once his news has been read, to ask again.
    @State private var read = 0

    var body: some View {
        Asked(league, about: .player(id), after: read) {
            try await league.ask(.player, PlayerArg(id))
        } content: { slice in
            TrayPage(slice.player.full, shows: .player(slice.player.id), named: true) { PlayerPage(slice: slice, league: league) }
                .tradeButton(for: slice, league: league)
                .inTeamColour(of: slice.player)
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

    var body: some View {
        PlayerHead(player: slice.player, owner: slice.owner, standing: slice.standing, status: slice.status, cells: cells)
        if slice.owner == nil { Onward("Suggested Bid", to: .waiver(slice.player.id)) }
        if !stats.isEmpty { Panel(PlayerWords.stats(slice)) { Text("Points") } content: { Lines(stats) { StatLine(stat: $0) } } }
        PointsPanel(slice: slice)
        RestPanel(slice: slice)
        if let yours = slice.yours, PlayerWords.readable(slice) { YourReadPanel(slice: slice, yours: yours, league: league) }
        if !slice.notes.isEmpty { Panel("Outlook") { Reasons(slice.notes.map { Reason($0) }).padding(.top, 4) } }
        if !slice.news.isEmpty { Panel("News") { Lines(slice.news) { NewsRow(news: $0) } } }
    }

    private var cells: [StatItem] {
        var out: [StatItem] = []
        if let score = slice.score {
            let heading = slice.heading.flatMap { $0.isNone ? nil : $0.text }
            out.append(StatItem(
                PlayerWords.now(slice), score.value.text,
                said: Spoken.sentence([score.spoken, slice.clock, slice.game.map(WeekWords.spoken(game:)), slice.day, heading.map { "projected final \($0)" }])))
        } else if PlayerWords.isOff(slice) {
            out.append(StatItem("Week \(slice.week)", "Bye"))
        } else if !slice.perWeek.isNone {
            out.append(StatItem("Projected a week", slice.perWeek.text))
        }
        if !slice.ppg.isNone { out.append(StatItem("Pts/game", slice.ppg.text)) }
        // By the weeks ahead, so not "this season".
        if let rank = slice.posRank { out.append(StatItem("Position rank", rank)) }
        return out
    }

    private var stats: [PlayerWords.Stat] { PlayerWords.box(slice) }
}

/// A part of his box score and what it was worth, or a figure for all of it.
private struct StatLine: View {
    let stat: PlayerWords.Stat

    var body: some View {
        Beside(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(stat.label).textRole(.label)
                if let text = stat.text { Text(text).detailed() }
            }
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            RowFigures(stat.points)
        }
        .frame(minHeight: 44)
        .said(Spoken.sentence([stat.label, stat.text, "\(Spoken.figure(stat.points)) points"]))
    }
}

/// What he has scored, week by week, over what was projected.
private struct PointsPanel: View {
    let slice: PlayerSlice
    /// The week a finger is on in the chart, or was last.
    @State private var picked: Int?

    var body: some View {
        let weeks = slice.weeks.compactMap { week in week.actual.map { WeekValue(week: week.week, value: $0, projected: week.projected) } }
        if weeks.contains(where: { $0.value != 0 }) {
            Panel("Points by Week") {
                WeekKey(weeks)
            } content: {
                VStack(alignment: .leading, spacing: 12) {
                    WeekBars("Points by week", weeks, picked: $picked)
                    if let week = slice.weeks.first(where: { $0.week == picked }) {
                        ProseText(
                            [.words("\(PlayerWords.week(week)): "), .figure(Figures.points(week.actual))] + (week.projected.map { [.words(", projected "), .figure(Figures.points($0))] } ?? []))
                    } else if let beat = PlayerWords.beat(slice) {
                        Text(beat).textRole(.detail)
                    }
                }
                .padding(.top, 4)
            }
        }
    }
}

/// What he is projected for from here: a week of it, and each week there is.
private struct RestPanel: View {
    let slice: PlayerSlice

    var body: some View {
        let ahead = PlayerWords.ahead(slice)
        if !ahead.isEmpty {
            Panel("Rest of Season") {
                VStack(alignment: .leading, spacing: 14) {
                    if !slice.perWeek.isNone {
                        BigFigure(
                            slice.perWeek.text,
                            [.words("pts/wk")] + (slice.value.n.map { [.words(", "), .figure(slice.value.text, Tone.of($0, edge: 0.05)), .words(" over a free agent")] } ?? []))
                    }
                    WeekTiles(ahead.map(tile))
                }
            }
        }
    }

    private func tile(_ week: PlayerWords.Ahead) -> WeekTile {
        let figure = Figures.points(week.projected)
        return WeekTile(
            week: week.week, opponent: week.opponent, figure: figure,
            spoken: Spoken.sentence(["Week \(week.week)", week.opponent.map { "against \(TeamColor.name($0))" } ?? "bye", week.projected == nil ? nil : "projected \(figure)"]))
    }
}

private struct NewsRow: View {
    let news: NewsLine

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(news.headline).textRole(.label)
            if !news.text.isEmpty { Text(news.text).textRole(.body).foregroundStyle(Ink.detail) }
            Text("\(news.source), \(news.at.date.formatted(.dateTime.month(.abbreviated).day()))").textRole(.detail).foregroundStyle(Ink.detail)
        }
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, 8)
        .accessibilityElement(children: .combine)
    }
}

// ---------- A trade ----------

extension View {
    /// Trades for him, or trades him away to whoever is picked, from his sheet's bar.
    fileprivate func tradeButton(for slice: PlayerSlice, league: League) -> some View { modifier(TradeButton(slice: slice, league: league)) }
}

private struct TradeButton: ViewModifier {
    let slice: PlayerSlice
    let league: League
    @State private var others: [TeamRef] = []
    @Environment(AppModel.self) private var app

    func body(content: Content) -> some View {
        content
            .toolbar {
                if let me = app.me, let owner = slice.owner {
                    if owner.id != me.id {
                        ToolbarItem(placement: .topBarTrailing) {
                            Button { build(from: owner.id, to: me.id, with: owner.id) } label: { TradeLabel() }.accessibilityLabel("Trade for \(slice.player.name)")
                        }
                    } else if !others.isEmpty {
                        ToolbarItem(placement: .topBarTrailing) {
                            Menu {
                                Section("Trade With") { ForEach(others) { team in Button(team.name) { build(from: me.id, to: team.id, with: team.id) } } }
                            } label: {
                                TradeLabel()
                            }
                            .accessibilityLabel("Trade \(slice.player.name)")
                        }
                    }
                }
            }
            .task(id: league.round) {
                guard slice.own == .mine, let standings = try? await league.ask(.standings) else { return }
                others = standings.rows.map(\.team).filter { !$0.mine }
            }
    }

    private func build(from: TeamID, to: TeamID, with them: TeamID) {
        guard let me = app.me else { return }
        app.build(DealArg(teams: [me.id, them], moves: [.init(slice.player.id, from: from, to: to)]))
    }
}

struct TradeLabel: View {
    var body: some View { Label("Trade", icon: .trades).labelStyle(.titleAndIcon).textRole(.title) }
}
