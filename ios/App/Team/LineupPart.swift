import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// This week's lineup: what it is projected for and where it ranks, the change that helps it most, and everyone in it.
struct LineupPart: View {
    let league: League

    var body: some View {
        Asked(league, about: .part(.lineup)) {
            try await league.ask(.lineup)
        } content: { slice in
            PartPage(league: league) { page(slice) }
        }
    }

    @ViewBuilder private func page(_ slice: LineupSlice) -> some View {
        Pair(.small, mine: .first, mark: .none, share: 0.68) { place in
            if place == .first {
                HeadHalf(title: "Week \(slice.week) projection", value: slice.current.text, under: slice.current.isNone ? nil : slice.changes > 0 ? "Best possible \(slice.best.text)" : "Your best lineup")
            } else {
                HeadHalf(title: "Rank", value: slice.rank.map(Figures.place) ?? "–", under: "of \(slice.teams)")
            }
        }
        .onPage()
        if let one = slice.elimination {
            Banner(["Elimination Game", TeamWords.lean(one)].compactMap { $0 }.joined(separator: ". "), icon: .alert, stat: one.win.isNone ? nil : one.win.text, unit: "to win", urgent: true)
                .said("Elimination Game, \(TeamWords.elimination(one))")
                .onPage()
        }
        if let change = TeamWords.change(slice) { ChangeBanner(change: change) }
        Panel("Starters") { Lines(slice.rows) { StarterLine(row: $0, note: TeamWords.note($0, slice)) } }
        if !slice.bench.isEmpty {
            Panel("Bench") {
                Lines(slice.bench) { row in
                    PlayerLine(row.player, detail: TeamWords.place(row.player, game: row.game), said: [row.score.spoken, row.game.map(WeekWords.spoken(game:))]) { ScoreText(row.score) }
                }
            }
        }
    }
}

/// One figure of the pair the page opens with.
private struct HeadHalf: View {
    let title: String
    let value: String
    let under: String?
    @Environment(\.trails) private var trails

    var body: some View {
        VStack(alignment: trails ? .trailing : .leading, spacing: 0) {
            Text(title).detailed().lineLimit(1).minimumScaleFactor(0.8)
            Text(value).textRole(.hero).contentTransition(.numericText()).lineLimit(1).minimumScaleFactor(0.6).padding(.vertical, 2)
            if let under { Text(under).detailed().lineLimit(1).minimumScaleFactor(0.8) }
        }
        .frame(maxWidth: .infinity, alignment: trails ? .trailing : .leading)
        .said(Spoken.sentence([title, Spoken.figure(value), under]))
    }
}

/// The change that adds the most, opening the players weighed for that place.
private struct ChangeBanner: View {
    let change: TeamWords.Change

    var body: some View {
        let said = Spoken.sentence([change.text, "\(Spoken.figure(change.gain)) points"])
        let banner = Banner(change.text, icon: .tip, stat: change.gain, unit: "pts")
        Group {
            if let route = change.opens { Opens(route, said: said, press: .tile) { banner } } else { banner.said(said) }
        }
        .onPage()
    }
}

/// A starter, or a place with nobody in it. With something to weigh it says so, and opens that.
private struct StarterLine: View {
    let row: LineupRow
    let note: String?

    var body: some View {
        let weigh = note == nil ? nil : TeamWords.weigh(row)
        if let player = row.player {
            PlayerLine(
                player, detail: TeamWords.place(player, in: row.slot, game: row.game), note: note, opens: weigh,
                said: [row.slot == player.pos ? nil : Spoken.position(row.slot), row.score.spoken, row.game.map(WeekWords.spoken(game:)), spokenNote]
            ) { ScoreText(row.score) }
        } else {
            let said = Spoken.sentence([Spoken.position(row.slot), "empty", spokenNote])
            if let route = TeamWords.weigh(row) { Opens(route, said: said) { empty } } else { empty.said(said) }
        }
    }

    private var spokenNote: String? { note?.replacingOccurrences(of: " pts", with: " points") }
    private var empty: some View {
        ListRow("Empty", detail: TeamWords.slot(row.slot) ?? row.slot, note: note) { IconDisc(.nobody, size: 40) } figures: {}
    }
}

/// An icon where a row's picture would be.
struct IconDisc: View {
    let icon: Icon
    let size: CGFloat
    /// For what has to do with winning it all.
    let gold: Bool

    init(_ icon: Icon, size: CGFloat = 36, gold: Bool = false) { (self.icon, self.size, self.gold) = (icon, size, gold) }

    var body: some View { Disc(icon: icon, size: size, gold: gold).grows() }

    private struct Disc: View {
        let icon: Icon
        let size: CGFloat
        let gold: Bool
        @ScaledMetric(relativeTo: .body) private var scale = 1.0

        var body: some View {
            IconImage(icon, size: size / 2).foregroundStyle(gold ? Ink.onGold : .detail).frame(width: size * scale, height: size * scale).background(gold ? Ink.gold : .box, in: .circle)
        }
    }
}
