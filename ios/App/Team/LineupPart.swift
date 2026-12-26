import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Your lineup slot by slot, what it is projected for against your best one, and who could take each place.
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
        let better = TeamWords.gain(slice).map { StatItem.Note.badge($0, .warn) }
        Panel("Week \(slice.week)") {
            StatGrid([
                StatItem(
                    "Projected", slice.current.text, unit: "pts",
                    note: slice.current.isNone ? nil : better ?? .plain("Your best lineup")),
                StatItem(
                    "Strength", slice.rank.map(Figures.place) ?? "–", unit: "of \(slice.teams)",
                    note: .plain("\(slice.lineup.text) a week, average \(slice.leagueAvg.text)")),
            ])
            if let one = slice.elimination { Callout(.insight, title: "Win or Go Home", TeamWords.elimination(one)) }
            if let close = slice.closest {
                Opens(.startSit([close.start.id, close.bench.id]), said: "Close call, \(close.start.name) over \(close.bench.name) by \(close.gap.text)") {
                    Beside {
                        Tag("Close call", tone: .warn)
                        Text("\(close.start.short) over \(close.bench.short) by \(close.gap.text)").textRole(.rowDetail)
                    }
                }
            }
            Onward("Weigh Two Against Two", to: .pairs)
        }
        Panel("Starters") { Lines(slice.rows) { SlotLine(row: $0) } }
        if !slice.bench.isEmpty {
            Panel("Bench") {
                Lines(slice.bench) { row in
                    PlayerLine(row.player, detail: row.game, said: [row.score.spoken, row.game.map(WeekWords.spoken(game:))]) { ScoreText(row.score) }
                }
            }
        }
    }
}

/// A slot and who has it, with the way to weigh him against your bench. A change worth making says what it adds.
private struct SlotLine: View {
    let row: LineupRow

    var body: some View {
        let weigh = TeamWords.weigh(row)
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 4) {
                if let player = row.player {
                    PlayerLine(player, tag: row.slot, detail: row.game, said: [row.slot, row.score.spoken, row.game.map(WeekWords.spoken(game:)), row.sit ? "sit him" : nil]) {
                        ScoreText(row.score)
                        if row.sit { Tag("Sit", tone: .warn) }
                    }
                } else {
                    HStack(spacing: 10) {
                        PosTag(row.slot)
                        Text("Empty").textRole(.rowName).toned(.warn)
                    }
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    .accessibilityElement(children: .combine)
                }
                // Kept empty where there is nobody to weigh, so that the figures line up.
                if let weigh, row.swap == nil { Weigh(route: weigh, slot: row.slot) } else { Color.clear.frame(width: 44, height: 1) }
            }
            if let swap = row.swap {
                let words = "\(swap.player.short) adds \(swap.gain.text)"
                if let weigh {
                    Opens(weigh, said: Spoken.sentence(["Start or sit", Spoken.position(row.slot), "\(swap.player.name) adds \(Spoken.figure(swap.gain.text))"])) { change(words) }
                } else {
                    change(words).accessibilityElement(children: .combine)
                }
            }
        }
    }

    private func change(_ words: String) -> some View {
        HStack(spacing: 6) {
            IconImage(.swap, size: 18)
            Text(words).textRole(.rowName)
        }
        .toned(.accent)
    }
}

private struct Weigh: View {
    let route: Route
    let slot: String
    @Environment(AppModel.self) private var app

    var body: some View {
        Button { app.trail.open(route) } label: {
            IconImage(.swap, size: 20).foregroundStyle(Color.ink(.detail)).frame(width: 44, height: 44).contentShape(Rectangle())
        }
        .buttonStyle(.row)
        .accessibilityLabel(Spoken.sentence(["Start or sit", Spoken.position(slot)]))
        .accessibilityIdentifier("open \(route.path)")
    }
}
