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
        case .opening(let step): step?.words ?? "Your league"
        default: "Playoff odds"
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
        case .you: "Your profile"
        case .league: "Teams and rosters"
        case .matchups: "Matchups"
        case .stats: "Player stats"
        case .ahead: "Projections"
        case .health: "Injuries"
        case .history: "Trades and moves"
        }
    }
}
