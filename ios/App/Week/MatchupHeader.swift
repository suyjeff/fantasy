import Design
import Screens
import Slices
import SwiftUI

/// A matchup at a glance: both scores, the odds, and who is still to play. On Week all of it is one button; in the tray
/// each side opens its team.
struct MatchupHeader: View {
    let row: MatchupRow
    var opensTeams = false
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        let pair = ScorePair(ScoreSide(row.a, over: row.over), ScoreSide(row.b, over: row.over))
        if opensTeams {
            pair.accessibilityHidden(true)
                .overlay {
                    let layout = size.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 0)) : AnyLayout(HStackLayout(spacing: 0))
                    layout {
                        half(row.a)
                        half(row.b)
                    }
                    .padding(8)
                }
        } else {
            pair
        }
    }

    private func half(_ side: SideScore) -> some View {
        Opens(.team(side.team.id), said: Self.spoken(side, over: row.over), press: .tile) { Color.clear.frame(maxHeight: .infinity) }
    }

    /// "Dense Tables, 7-5, Live, 39.7 so far, 28 percent to win, 3 to play, projected final 98.7".
    static func spoken(_ side: SideScore, over: Bool) -> String {
        Spoken.sentence([
            side.team.name, side.record, side.score.spoken, side.win.isNone ? nil : "\(Spoken.figure(side.win.text)) to win", WeekWords.left(side, over: over),
            WeekWords.heading(side).map { "projected final \(Spoken.figure($0))" },
        ])
    }

    static func spoken(_ row: MatchupRow) -> String { Spoken.sentence([row.round, spoken(row.a, over: row.over), "against", spoken(row.b, over: row.over)]) }
}

extension ScoreSide {
    init(_ side: SideScore, over: Bool) {
        let odds = !over && !side.win.isNone
        self.init(
            id: side.team.id.rawValue, name: side.team.name, picture: side.team.picture, mine: side.team.mine, score: side.score.value.text, kind: side.score.kind.drawn,
            state: WeekWords.toPlay(side, over: over).first, isPlaying: side.playing > 0, expected: WeekWords.heading(side), odds: odds ? side.win.text : nil,
            chance: odds ? side.win.n : nil)
    }
}
