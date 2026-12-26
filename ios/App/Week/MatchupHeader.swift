import Design
import Screens
import Slices
import SwiftUI

/// A matchup at a glance: both scores, the odds, and who is still to play. On Week all of it is one button; in the tray
/// each side opens its team.
struct MatchupHeader: View {
    let row: MatchupRow
    let decidedBy: String?
    var opensTeams = false
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Beside(alignment: .bottom, spacing: 12) {
                side(row.a, trailing: false)
                side(row.b, trailing: true)
            }
            if !row.a.win.isNone || !row.b.win.isNone {
                HStack(spacing: 10) {
                    Text(row.a.win.text).textRole(.rowFigure).lineLimit(1).fixedSize()
                    WinBar(row.a.win.n, first: (row.a.team.name, row.a.win.text), second: (row.b.team.name, row.b.win.text))
                    Text(row.b.win.text).textRole(.rowFigure).lineLimit(1).fixedSize()
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("Win odds, \(row.a.team.name) \(Spoken.figure(row.a.win.text)), \(row.b.team.name) \(Spoken.figure(row.b.win.text))")
                .accessibilityAddTraits(.isStaticText)
            }
            if let decided = WeekWords.decided(decidedBy, over: row.over) { Text(decided).detailed() }
        }
    }

    @ViewBuilder private func side(_ side: SideScore, trailing: Bool) -> some View {
        if opensTeams {
            Opens(.team(side.team.id), said: Self.spoken(side, over: row.over)) { column(side, trailing: trailing) }
        } else {
            column(side, trailing: trailing)
        }
    }

    /// The far side is set from the right, unless the two are one over the other.
    private func column(_ side: SideScore, trailing: Bool) -> some View {
        let right = trailing && !size.isAccessibilitySize
        return VStack(alignment: right ? .trailing : .leading, spacing: 2) {
            HStack(spacing: 8) {
                if !right { Crest(team: side.team) }
                VStack(alignment: right ? .trailing : .leading, spacing: 0) {
                    Text(side.team.name).textRole(.rowName).lineLimit(size.isAccessibilitySize ? nil : 2)
                        .multilineTextAlignment(right ? .trailing : .leading)
                    Text(side.record).detailed()
                }
                if right { Crest(team: side.team) }
            }
            ScoreText(side.score, role: .heroScore)
            if let left = WeekWords.left(side, over: row.over) { Text(left).detailed() }
            if let heading = WeekWords.heading(side) { Text("\(heading) proj").textRole(.detailFigure) }
        }
        .frame(maxWidth: .infinity, alignment: right ? .trailing : .leading)
    }

    /// "Dense Tables, 7-5, Live, 39.7 so far, 28 percent to win, 3 left, 3 on now, heading for 98.7".
    static func spoken(_ side: SideScore, over: Bool) -> String {
        Spoken.sentence([
            side.team.name, side.record, side.score.spoken, side.win.isNone ? nil : "\(Spoken.figure(side.win.text)) to win",
            WeekWords.left(side, over: over)?.replacingOccurrences(of: " · ", with: ", "),
            WeekWords.heading(side).map { "heading for \(Spoken.figure($0))" },
        ])
    }
}
