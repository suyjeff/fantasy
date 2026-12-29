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
