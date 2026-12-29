import Design
import Screens
import Slices
import SwiftUI

/// Your live score over the tab bar, from the first kickoff until the week settles (`WeekWords.live`). It opens the matchup.
struct LiveAccessory: View {
    let row: MatchupRow
    @Environment(AppModel.self) private var app
    @Environment(\.tabViewBottomAccessoryPlacement) private var placement

    var body: some View {
        Button {
            app.trail.open(.matchup(row.a.team.id, row.b.team.id))
        } label: {
            HStack(spacing: 8) {
                // Beside a shrunken tab bar there is room for the scores alone.
                if placement != .inline { Crest(team: row.a.team, size: 26) }
                ScoreText(row.a.score)
                Group {
                    if placement == .inline || row.a.win.isNone {
                        Spacer(minLength: 4)
                    } else {
                        Text(row.a.win.text).textRole(.smallFigure).fixedSize()
                        OddsBar(row.a.win.n, mine: row.a.team.mine ? .first : row.b.team.mine ? .second : nil, teams: (row.a.team.id.rawValue, row.b.team.id.rawValue))
                        Text(row.b.win.text).textRole(.smallFigure).fixedSize()
                    }
                }
                .foregroundStyle(Ink.detail)
                ScoreText(row.b.score)
                if placement != .inline { Crest(team: row.b.team, size: 26) }
            }
            .padding(.horizontal, 14)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        // The bar's height is the system's.
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
        .accessibilityLabel(Spoken.sentence(["Your matchup", MatchupHeader.spoken(row)]))
        .accessibilityIdentifier("live-accessory")
    }
}
