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
        VStack(spacing: 14) {
            Faceoff { side($0 == .first ? row.a : row.b) }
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
            if let decided = WeekWords.decided(decidedBy, over: row.over) { Text(decided).detailed().multilineTextAlignment(.center) }
        }
        .frame(maxWidth: .infinity)
    }

    @ViewBuilder private func side(_ side: SideScore) -> some View {
        if opensTeams {
            Opens(.team(side.team.id), said: Self.spoken(side, over: row.over)) { column(side) }
        } else {
            column(side)
        }
    }

    /// Both scores stand on one line, however many the names above them take.
    private func column(_ side: SideScore) -> some View {
        VStack(spacing: 2) {
            Crest(team: side.team, size: 52).padding(.bottom, 6)
            Text(side.team.name).textRole(.rowName).lineLimit(size.isAccessibilitySize ? nil : 2)
            Text(side.record).detailed()
            Spacer(minLength: 4)
            ScoreText(side.score, role: .heroScore)
            if let heading = WeekWords.heading(side) { Text(heading).textRole(.rowFigure).foregroundStyle(Color.ink(.detail)).lineLimit(1) }
            if let left = WeekWords.left(side, over: row.over) { Text(left).detailed() }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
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
