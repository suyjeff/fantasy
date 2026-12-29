import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// One player to add, in his NFL team's colour: what he gains you, what to bid, and who to drop for him.
struct WaiverTray: View {
    let id: PlayerID
    let league: League

    var body: some View {
        Asked(league, about: .waiver(id)) {
            try await league.ask(.waiver, PlayerArg(id))
        } content: { slice in
            TrayPage(slice.player.full, shows: .waiver(slice.player.id), named: true) { WaiverPage(slice: slice) }
                .inTeamColour(of: slice.player)
        }
    }
}

private struct WaiverPage: View {
    let slice: WaiverSlice

    var body: some View {
        let claim = WaiverWords(slice)
        PlayerHead(player: slice.player, standing: slice.standing, status: PlayerWords.status(slice.player), cells: cells(claim))
        if let drop = claim.drop {
            Panel("Drop") {
                PlayerLine(drop, detail: drop.pos, note: claim.others.isEmpty ? nil : "You could also drop \(claim.others)", said: ["to drop", claim.others.isEmpty ? nil : "You could also drop \(claim.others)"]) {}
            }
        }
        let reasons = self.reasons(claim)
        if !reasons.isEmpty { Panel("Reasons") { Reasons(reasons).padding(.top, 4) } }
        Onward("Player Details", to: .player(slice.player.id))
    }

    private func cells(_ claim: WaiverWords) -> [StatItem] {
        var out: [StatItem] = []
        if let gain = claim.gain, let unit = claim.unit {
            let rate = unit == "pts/wk"
            out.append(StatItem(slice.move?.kind == .handcuff ? "Projected a week" : rate ? "Pts/wk gained" : unit.hasPrefix("week") ? "Gain in \(unit)" : unit.prefix(1).uppercased() + unit.dropFirst(), gain, tone: gain.hasPrefix("+") ? .pos : .neutral))
        }
        if let bid = claim.bid { out.append(StatItem("Bid", bid.bid.text)) }
        if !slice.left.isNone { out.append(StatItem("FAAB left", slice.left.text)) }
        return out
    }

    /// Where he would play and what a bid takes, before the case for him.
    private func reasons(_ claim: WaiverWords) -> [Reason] {
        [claim.place, claim.text, claim.bid?.note].compactMap { $0 }.map { Reason($0) } + (slice.reasons + (claim.bid?.reasons ?? [])).map { Reason($0) }
    }
}
