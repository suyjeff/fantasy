import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Two teams this week: the score, what's at stake, and their slots facing each other in pairs.
struct MatchupTray: View {
    let a: TeamID
    let b: TeamID
    let league: League

    var body: some View {
        Asked(league) {
            try await league.ask(.matchup, MatchupArg(a, b))
        } content: { slice in
            TrayPage(slice.matchup.round ?? "Week \(slice.week)", shows: .matchup(slice.matchup.a.team.id, slice.matchup.b.team.id)) { MatchupPage(slice: slice) }
        }
    }
}

private struct MatchupPage: View {
    let slice: MatchupSlice

    var body: some View {
        let (a, b) = (slice.matchup.a.team, slice.matchup.b.team)
        Panel { MatchupHeader(row: slice.matchup, decidedBy: slice.decidedBy, opensTeams: true) }
        Panel("Lineups") {
            Lines(slice.pairs) { pair in SlotRow(slot: pair.slot, a: pair.a, b: pair.b, teams: (a, b)) }
        }
        stakes(a, slice.stakesA)
        stakes(b, slice.stakesB)
        if !slice.deciders.isEmpty {
            Panel("Who Decides It") {
                Lines(slice.deciders) { decider in
                    PlayerLine(
                        decider.player, detail: [decider.team.name, decider.game].compactMap { $0 }.joined(separator: " · "),
                        said: [decider.team.name, decider.game.map(WeekWords.spoken(game:)), "swings it \(decider.swing.text.replacingOccurrences(of: "±", with: "")) points either way"]
                    ) { Text(decider.swing.text).textRole(.rowFigure).lineLimit(1) }
                }
            }
        }
        thin(a, slice.thinA)
        thin(b, slice.thinB)
        if !slice.benchA.isEmpty || !slice.benchB.isEmpty {
            Panel("Benches") {
                Lines(Array(0..<max(slice.benchA.count, slice.benchB.count))) { i in
                    SlotRow(slot: "BN", a: i < slice.benchA.count ? slice.benchA[i] : nil, b: i < slice.benchB.count ? slice.benchB[i] : nil, teams: (a, b))
                }
            }
        }
    }

    @ViewBuilder private func stakes(_ team: TeamRef, _ stake: Stake?) -> some View {
        let lines = WeekWords.stakes(stake)
        if !lines.isEmpty {
            Panel("At Stake for \(team.name)") { ForEach(lines, id: \.label) { LabeledContent($0.label, value: $0.value) } }
                .labeledContentStyle(.figure)
        }
    }

    @ViewBuilder private func thin(_ team: TeamRef, _ spots: [WeakSpot]) -> some View {
        if !spots.isEmpty {
            Panel("Where \(team.name) Is Thin") {
                Reasons(spots.map { Reason([$0.player?.name, $0.text].compactMap { $0 }.joined(separator: ", "), .warn, claim: $0.slot) })
            }
        }
    }
}

/// A slot's two players, facing. At the accessibility sizes, one over the other under the slot's name.
private struct SlotRow: View {
    let slot: String
    let a: SlotSide?
    let b: SlotSide?
    let teams: (TeamRef, TeamRef)
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        if size.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 6) {
                PosTag(slot)
                half(a, teams.0, right: false)
                half(b, teams.1, right: false)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        } else {
            HStack(alignment: .top, spacing: 8) {
                half(a, teams.0, right: false)
                PosTag(slot).padding(.top, 2)
                half(b, teams.1, right: true)
            }
        }
    }

    @ViewBuilder private func half(_ side: SlotSide?, _ team: TeamRef, right: Bool) -> some View {
        if let side, let player = side.player {
            Opens(.player(player.id), said: spoken(side, player, team)) {
                VStack(alignment: right ? .trailing : .leading, spacing: 2) {
                    Text(player.short).textRole(.rowName).multilineTextAlignment(right ? .trailing : .leading)
                    ScoreText(side.score)
                    if let detail = detail(side) { Text(detail).detailed().multilineTextAlignment(right ? .trailing : .leading) }
                    if let line = side.line { Text(line).detailed().multilineTextAlignment(right ? .trailing : .leading) }
                }
                .frame(maxWidth: .infinity, alignment: right ? .trailing : .leading)
            }
        } else {
            Text("Empty").detailed().frame(maxWidth: .infinity, minHeight: 44, alignment: right ? .trailing : .leading)
                .accessibilityLabel("\(team.name), empty")
        }
    }

    /// "@ NYG · Q4 8:30", "vs DAL · Mon, Dec 7", or that he's off.
    private func detail(_ side: SlotSide) -> String? {
        guard let game = side.game else { return "Bye" }
        return [game, side.clock ?? (side.score.kind == .final ? "Final" : side.day)].compactMap { $0 }.joined(separator: " · ")
    }

    private func spoken(_ side: SlotSide, _ player: PlayerRef, _ team: TeamRef) -> String {
        Spoken.sentence([
            player.spoken, team.name, side.score.spoken, side.game.map(WeekWords.spoken(game:)) ?? "bye", side.clock ?? side.day, side.line,
        ])
    }
}
