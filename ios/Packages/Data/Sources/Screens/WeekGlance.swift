import Foundation
import Glances
import Slices

extension Glance.Kind {
  init(_ kind: ScoreKind) {
    self = switch kind {
    case .proj: .proj
    case .live: .live
    case .final: .final
    case .banked: .banked
    }
  }
}

extension Glance {
  /// Week's matchup as the widgets show it, in the words Week has for it.
  public init(_ week: WeekSlice, at: Date) {
    func side(_ side: SideScore, over: Bool) -> Side {
      Side(
        id: side.team.id.rawValue, name: side.team.name, kind: Kind(side.score.kind), score: side.score.value.text, win: side.win.isNone ? nil : side.win.text, share: side.win.n,
        // A widget has room for one of the two: who is on now, else who is still to come.
        left: WeekWords.toPlay(side, over: over).first)
    }
    let row = week.matchup
    self.init(title: row?.round ?? WeekWords.title(week), mine: row.map { side($0.a, over: $0.over) }, theirs: row.map { side($0.b, over: $0.over) }, at: at)
  }
}
