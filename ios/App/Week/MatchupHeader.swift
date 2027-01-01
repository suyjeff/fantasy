import Design
import Screens
import Slices
import SwiftUI

/// A matchup at a glance: both scores and the odds, or who won. On Week all of it is one button; in the tray
/// each side opens its team.
struct MatchupHeader: View {
    let row: MatchupRow
    var opensTeams = false
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        let pair = ScorePair(ScoreSide(row.a, in: row), ScoreSide(row.b, in: row), round: row.round)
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
            side.team.name, side.record, side.score.spoken, side.win.isNone ? nil : "\(Spoken.figure(side.win.text)) to win", over ? nil : WeekWords.left(side, over: over),
            WeekWords.heading(side).map { "projected final \(Spoken.figure($0))" },
        ])
    }

    static func spoken(_ row: MatchupRow) -> String { Spoken.sentence([row.round, spoken(row.a, over: row.over), "against", spoken(row.b, over: row.over)]) }
}

extension ScoreSide {
    /// A side of a game that is over.
    init(_ team: TeamRef, _ score: Slices.Figure, won: Bool) {
        self.init(id: team.id.rawValue, name: team.name, picture: team.picture, mine: team.mine, score: score.text, kind: .final, won: won)
    }
    init(_ side: SideScore, in row: MatchupRow) {
        let odds = !row.over && !side.win.isNone
        self.init(
            id: side.team.id.rawValue, name: side.team.name, picture: side.team.picture, mine: side.team.mine, score: side.score.value.text, kind: side.score.kind.drawn,
            won: WeekWords.winner(row) == side.team.id, expected: WeekWords.heading(side), odds: odds ? side.win.text : nil,
            chance: odds ? side.win.n : nil)
    }
}
