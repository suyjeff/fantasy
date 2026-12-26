import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// One player to claim: what he adds, what to bid, and who goes.
struct WaiverTray: View {
    let id: PlayerID
    let league: League

    var body: some View {
        Asked(league, about: .waiver(id)) {
            try await league.ask(.waiver, PlayerArg(id))
        } content: { slice in
            TrayPage(slice.player.name, shows: .waiver(slice.player.id)) { WaiverPage(slice: slice) }
        }
    }
}

private struct WaiverPage: View {
    let slice: WaiverSlice

    var body: some View {
        let claim = WaiverWords(slice)
        Panel {
            PlayerLine(slice.player, detail: slice.standing, said: [slice.standing]) { IconImage(.forward, size: 18).foregroundStyle(Color.ink(.detail)) }
            StatGrid([
                StatItem("Adds", claim.gain ?? "–", unit: claim.unit, note: claim.place.map { .plain($0) }),
                claim.bid.map { StatItem("Bid", $0.bid.text, unit: slice.left.isNone ? nil : "of \(slice.left.text)", note: .plain($0.note)) },
            ].compactMap { $0 })
            if let text = claim.text { Text(text).textRole(.rowDetail).fixedSize(horizontal: false, vertical: true) }
        }
        if let drop = claim.drop {
            Panel("Drop") {
                PlayerLine(drop, detail: nil, said: ["to drop"]) {}
                if !claim.others.isEmpty { Text("Or \(claim.others)").detailed() }
            }
        }
        let reasons = slice.reasons + (claim.bid?.reasons ?? [])
        if !reasons.isEmpty { Panel("Why") { Reasons(reasons.map { Reason($0) }) } }
    }
}
