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
        HeroPanel("Week \(slice.week)") {
            StatGrid([
                StatItem(
                    "Projected", slice.current.text, unit: "pts",
                    note: slice.current.isNone ? nil : better ?? .plain("Your best lineup")),
                StatItem(
                    "Strength", slice.rank.map(Figures.place) ?? "–", unit: "of \(slice.teams)",
                    note: .plain("\(slice.lineup.text) a week, average \(slice.leagueAvg.text)")),
            ])
            if let close = slice.closest {
                Opens(.startSit([close.start.id, close.bench.id]), said: "Close call, \(close.start.name) over \(close.bench.name) by \(close.gap.text)") {
                    Beside {
                        Tag("Close call", tone: .warn)
                        Text("\(close.start.short) over \(close.bench.short) by \(close.gap.text)").textRole(.rowDetail)
                    }
                }
            }
        }
        if let one = slice.elimination { PageHead { Callout(.insight, title: "Win or Go Home", TeamWords.elimination(one)) } }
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

/// A slot and who has it. A change worth making says what it adds, and opens the two weighed against each other.
private struct SlotLine: View {
    let row: LineupRow

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let player = row.player {
                PlayerLine(player, tag: row.slot, detail: row.game, said: [row.slot, row.score.spoken, row.game.map(WeekWords.spoken(game:)), row.sit ? "sit him" : nil]) {
                    ScoreText(row.score)
                    if row.sit { Tag("Sit", tone: .warn) }
                }
            } else {
                ListRow("Empty") {
                    IconImage(.nobody).foregroundStyle(Color.ink(.detail)).frame(width: 36, height: 36).background(Color.fill, in: .rect(cornerRadius: 9, style: .continuous))
                } detail: {
                    PosTag(row.slot)
                } figures: {}
                .accessibilityElement(children: .combine)
            }
            if let swap = row.swap {
                if let weigh = TeamWords.weigh(row) {
                    Opens(weigh, said: Spoken.sentence(["Start or sit", Spoken.position(row.slot), "\(swap.player.name) adds \(Spoken.figure(swap.gain.text))"])) { change(swap) }
                } else {
                    change(swap).accessibilityElement(children: .combine)
                }
            }
        }
    }

    private func change(_ swap: LineupRow.Swap) -> some View {
        Text("Start \(swap.player.short), adds \(swap.gain.text)").textRole(.chip).toned(.accent).padding(.leading, 48)
    }
}
