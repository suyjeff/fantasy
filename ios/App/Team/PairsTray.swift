import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Two of yours against two others: which pair to start. Any of the four can be changed for another on your team.
struct PairsTray: View {
    let league: League
    /// Nil until one is changed: the engine's own closest pairs.
    @State private var sets: [[PlayerID]]?
    @State private var roster: [PlayerRef] = []

    var body: some View {
        // `Asked` says why.
        let _ = roster
        Asked(league, about: .pairs, again: sets) {
            let slice = try await league.ask(.startSit, StartSitArg(sets: sets ?? []))
            return slice.options.count == 2 && slice.options.allSatisfy { $0.players.count == 2 } ? slice : nil
        } content: { (slice: StartSitSlice) in
            TrayPage(slice.headline.isEmpty ? "Two Against Two" : slice.headline, shows: .pairs) {
                Panel {
                    ForEach(slice.options, id: \.key) { pair($0, in: slice) }
                }
                StartSitCase(slice: slice)
            }
        }
        .task(id: league.round) { if let slice = try? await league.ask(.roster) { roster = slice.rows.map(\.player) } }
    }

    private func pair(_ option: StartSitOption, in slice: StartSitSlice) -> some View {
        let picked = option.key == slice.pick
        return VStack(alignment: .leading, spacing: 8) {
            Beside {
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    Text(option.exp.text).textRole(.statFigure)
                    Text("pts").detailed()
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("\(TradeWords.list(option.players.map(\.name))), projected \(option.exp.text)\(picked ? ", the pick" : "")")
                .accessibilityAddTraits(.isStaticText)
                if picked { Tag("Start", tone: .pos).accessibilityHidden(true) }
            }
            ForEach(option.players) { player($0, in: slice) }
            if let top = option.top.n {
                Meter(top, of: 1, tone: picked ? .accent : .neutral).accessibilityHidden(true)
                Text("\(option.top.text) to score more").detailed()
            }
        }
        .tiled(chosen: picked)
    }

    private func player(_ player: PlayerRef, in slice: StartSitSlice) -> some View {
        let taken = Set(slice.options.flatMap(\.players).map(\.id))
        let facts = slice.players.first { $0.player.id == player.id }
        return Menu {
            ForEach(roster.filter { !taken.contains($0.id) }) { other in
                Button("\(other.name), \(other.pos)") {
                    sets = slice.options.map { option in option.players.map { $0.id == player.id ? other.id : $0.id } }
                }
            }
        } label: {
            HStack(spacing: 10) {
                Face(player: player)
                VStack(alignment: .leading, spacing: 2) {
                    Text(player.name).textRole(.rowName).multilineTextAlignment(.leading)
                    HStack(spacing: 6) {
                        PosTag(player.pos)
                        if let facts { Text(facts.game).detailed() }
                    }
                }
                Spacer(minLength: 0)
                if let facts { ScoreText(facts.exp.text, .projected) }
                IconImage(.choose, size: 18).toned(.accent)
            }
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .foregroundStyle(Color.primary)
        .accessibilityLabel(Spoken.sentence([player.spoken, facts.map { "projected \($0.exp.text)" }]))
        .accessibilityHint("Swaps in another from your team")
        .sensoryFeedback(.tick, trigger: player.id)
    }
}
