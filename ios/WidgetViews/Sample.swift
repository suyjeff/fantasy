import Foundation
import Glances

extension Glance {
    /// Made up, for where there is no league to show.
    static func sample(at: Date) -> Glance {
        Glance(
            title: "Week 13", mine: Side(id: "1", name: "Your Team", kind: .live, score: "88.1", win: "64%", share: 0.64, left: "2 playing"),
            theirs: Side(id: "4", name: "Their Team", kind: .live, score: "79.4", win: "36%", share: 0.36, left: "1 playing"), at: at)
    }
}
