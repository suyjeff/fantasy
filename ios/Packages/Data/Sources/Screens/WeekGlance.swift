import Foundation
import Glances
import Slices

extension Glance {
  /// Week's matchup as the widgets show it, in the words Week has for it.
  public init(_ week: WeekSlice, at: Date) {
    func side(_ side: SideScore, over: Bool) -> Side {
      Side(
        name: side.team.name, kind: side.score.kind, score: side.score.value.text, win: side.win.isNone ? nil : side.win.text, share: side.win.n,
        left: WeekWords.left(side, over: over))
    }
    let row = week.matchup
    self.init(title: row?.round ?? WeekWords.title(week), mine: row.map { side($0.a, over: $0.over) }, theirs: row.map { side($0.b, over: $0.over) }, at: at)
  }
}
