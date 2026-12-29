import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Two teams this week, or in one already played: the score, what a win is worth, and their slots facing each other in pairs.
struct MatchupTray: View {
    let a: TeamID
    let b: TeamID
    var week: Int?
    let league: League

    var body: some View {
        Asked(league, about: .matchup(a, b, week: week)) {
            try await league.ask(.matchup, MatchupArg(a, b, week: week))
        } content: { slice in
            TrayPage(slice.matchup.round ?? "Week \(slice.week) Matchup", shows: .matchup(slice.matchup.a.team.id, slice.matchup.b.team.id, week: week)) { MatchupPage(slice: slice) }
        }
    }
}

private struct MatchupPage: View {
    let slice: MatchupSlice

    var body: some View {
        let (a, b) = (slice.matchup.a.team, slice.matchup.b.team)
        MatchupHeader(row: slice.matchup, opensTeams: true).onPage()
        Panel("Lineups") {
            // At each side's edge, over its players.
            HStack(spacing: 12) {
                StillOn(side: slice.matchup.a, over: slice.matchup.over, named: true)
                Spacer(minLength: 0)
                StillOn(side: slice.matchup.b, over: slice.matchup.over, named: true)
            }
            .detailed()
            Lines(slice.pairs) { pair in SlotRow(slot: pair.slot, a: pair.a, b: pair.b, teams: (a, b)) }
        }
        if !slice.deciders.isEmpty {
            Panel("Key Players") {
                Text("win odds").accessibilityHidden(true)
            } content: {
                Lines(slice.deciders) { decider in
                    PlayerLine(
                        decider.player, detail: [whose(decider.team), decider.game].compactMap { $0 }.joined(separator: ", "),
                        said: [
                            decider.team.name, decider.game.map(WeekWords.spoken(game:)),
                            "plus or minus \(Spoken.figure(decider.swing.text.replacingOccurrences(of: "±", with: ""))) win odds",
                        ]
                    ) { RowFigures(decider.swing.text) }
                }
            }
        }
        stakes(a, slice.stakesA)
        stakes(b, slice.stakesB)
        thin(a, slice.thinA)
        thin(b, slice.thinB)
        if !slice.benchA.isEmpty || !slice.benchB.isEmpty {
            Panel("Benches") {
                Lines(Array(0..<max(slice.benchA.count, slice.benchB.count))) { i in
                    SlotRow(slot: nil, a: i < slice.benchA.count ? slice.benchA[i] : nil, b: i < slice.benchB.count ? slice.benchB[i] : nil, teams: (a, b))
                }
            }
        }
    }

    /// With you in it there are only two sides.
    private func whose(_ team: TeamRef) -> String {
        slice.matchup.a.team.mine || slice.matchup.b.team.mine ? team.mine ? "Yours" : "Theirs" : team.name
    }

    @ViewBuilder private func stakes(_ team: TeamRef, _ stake: Stake?) -> some View {
        if let stake { StakesPanel(title: "\(stake.label.capitalized), \(team.name)", stakes: stake, mine: team.mine) }
    }

    @ViewBuilder private func thin(_ team: TeamRef, _ spots: [WeakSpot]) -> some View {
        if !spots.isEmpty {
            Panel("Weak Spots, \(team.name)") {
                Lines(spots) { spot in
                    if let player = spot.player {
                        PlayerLine(player, detail: spot.text, said: [spot.text]) {}
                    } else {
                        ListRow("\(spot.slot), empty", detail: nil) {} figures: {}.said("\(spot.slot), empty")
                    }
                }
            }
        }
    }
}

/// A slot's two players, facing, with its name between. At the accessibility sizes, one over the other under it.
private struct SlotRow: View {
    let slot: String?
    let a: SlotSide?
    let b: SlotSide?
    let teams: (TeamRef, TeamRef)
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        if size.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 6) {
                if let slot { name(slot) }
                half(a, teams.0, trails: false)
                half(b, teams.1, trails: false)
            }
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, alignment: .leading)
        } else {
            HStack(spacing: 6) {
                half(a, teams.0, trails: false)
                if let slot { name(slot) } else { Color.clear.frame(width: 8, height: 1) }
                half(b, teams.1, trails: true)
            }
            .frame(minHeight: 54)
        }
    }

    private func name(_ slot: String) -> some View {
        SlotPill(slot == "FLEX" ? "FLX" : slot == "SUPER_FLEX" ? "SF" : slot, position: slot).dynamicTypeSize(...DynamicTypeSize.accessibility2)
    }

    @ViewBuilder private func half(_ side: SlotSide?, _ team: TeamRef, trails: Bool) -> some View {
        let edge: Alignment = trails ? .trailing : .leading
        if let side, let player = side.player {
            Opens(.player(player.id), said: spoken(side, player, team)) {
                HStack(spacing: 8) {
                    if !trails { face(side, player) }
                    VStack(alignment: trails ? .trailing : .leading, spacing: 0) {
                        Text(player.brief).textRole(.detail).lineLimit(size.isAccessibilitySize ? nil : 1).minimumScaleFactor(0.8)
                        // His score is next to him, and how far his game is gives way to it.
                        ViewThatFits(in: .horizontal) {
                            HStack(alignment: .firstTextBaseline, spacing: 6) {
                                if trails { state(side).frame(idealWidth: 42, maxWidth: .infinity, alignment: .trailing); score(side) } else { score(side); state(side).frame(idealWidth: 42, maxWidth: .infinity, alignment: .leading) }
                            }
                            score(side)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: edge)
                    if trails { face(side, player) }
                }
                .frame(maxWidth: .infinity, alignment: edge)
            }
        } else {
            Text("Empty").detailed().frame(maxWidth: .infinity, minHeight: 44, alignment: edge).accessibilityLabel(Spoken.sentence([slot, team.name, "empty"]))
        }
    }

    /// An injury is today's, so a week long played doesn't have it.
    private func face(_ side: SlotSide, _ player: PlayerRef) -> some View { Face(player: player, size: 36, marked: side.game != nil) }
    /// All of it, whatever is beside it.
    private func score(_ side: SlotSide) -> some View { ScoreText(side.score, role: .smallFigure, dotted: false).fixedSize().layoutPriority(1) }

    /// How far his game is, or who it is against.
    @ViewBuilder private func state(_ side: SlotSide) -> some View {
        if let words = side.clock ?? (side.score.kind == .final && side.game != nil ? "Final" : side.game) { Text(words == "BYE" ? "Bye" : words).textRole(.detail).foregroundStyle(Ink.detail).lineLimit(1).minimumScaleFactor(0.8) }
    }

    private func spoken(_ side: SlotSide, _ player: PlayerRef, _ team: TeamRef) -> String {
        Spoken.sentence([player.spoken, team.name, side.score.spoken] + WeekWords.spokenGame(side) + [side.line])
    }
}
