import Design
import LeagueModel

/// What a league being opened is on, drawn: a tab's own icon where it is what that tab is about.
extension League.Stage {
    var icon: Icon {
        switch self {
        case .opening(let step): step?.icon ?? .league
        default: .dice
        }
    }
    var words: String {
        switch self {
        case .opening(let step): step?.words ?? "Loading your league…"
        default: "Working out playoff odds…"
        }
    }
    /// How far along it is: a step more with each thing that is read, and then the odds.
    var share: Double {
        let steps = LoadStep.allCases
        switch self {
        case .opening(let step): return Double(step.flatMap { steps.firstIndex(of: $0) }.map { $0 + 1 } ?? 0) / Double(steps.count + 2)
        default: return Double(steps.count + 1) / Double(steps.count + 2)
        }
    }
}

extension LoadStep {
    fileprivate var icon: Icon {
        switch self {
        case .you: .account
        case .league: .league
        case .matchups: .week
        case .stats: .team
        case .ahead: .calendar
        case .health: .health
        case .history: .trades
        }
    }
    fileprivate var words: String {
        switch self {
        case .you: "Loading your profile…"
        case .league: "Loading teams and rosters…"
        case .matchups: "Loading matchups…"
        case .stats: "Loading player stats…"
        case .ahead: "Loading projections…"
        case .health: "Loading injuries…"
        case .history: "Loading trades…"
        }
    }
}
