import Design
import Foundation
import Slices

// Slices and Design both have a tone and a kind of score. In a view the plain names are the drawn ones.
typealias Tone = Design.Tone
typealias ScoreKind = Design.ScoreKind

extension Slices.Tone {
    var drawn: Tone { Tone(rawValue: rawValue) ?? .neutral }
}

extension Tone {
    init(_ result: GameResult?) { self = result == .win ? .pos : result == .loss ? .neg : .neutral }
}

extension GameResult {
    var word: String { self == .win ? "won" : self == .loss ? "lost" : "tied" }
}

/// Those that there are, with commas between: "RB, KC".
func facts(_ parts: String?...) -> String { parts.compactMap { $0 }.joined(separator: ", ") }

extension Pill {
    /// How likely the other manager is to say yes.
    init(_ odds: OddsRead) { self.init(odds: odds.label, odds.tone.drawn) }
}

extension Slices.ScoreKind {
    var drawn: ScoreKind { ScoreKind(rawValue: rawValue) ?? .final }
}

extension ScoreText {
    init(_ score: Score, role: TypeRole = .figure, dotted: Bool = true) { self.init(score.value.text, score.kind.drawn, role: role, dotted: dotted) }
}

extension Score {
    /// "Projected 19.6", "Live, 7.4 so far".
    var spoken: String { kind.drawn.spoken(value.text) }
}

extension Reason {
    init(_ line: ReasonLine) { self.init(line.text, line.tone.drawn, claim: line.label) }
}

extension PlayerRef {
    /// "Jayden Daniels, quarterback, questionable".
    var spoken: String {
        let injury = injury.map { $0 == "Q" ? "questionable" : $0 == "D" ? "doubtful" : $0 == "IR" ? "injured reserve" : $0.lowercased() }
        return Spoken.sentence([name, unit ? nil : Spoken.position(pos), injury])
    }

    /// His name where there is room for all of it. A team's defense is "PHI D/ST", so that it isn't taken for the team.
    var full: String { unit ? defense : name }
    /// "J. Daniels", or "PHI D/ST".
    var brief: String { unit ? defense : short }
    private var defense: String { "\(nfl ?? short) D/ST" }

    /// Cut out of its background where ESPN has him, and otherwise as Sleeper does.
    var picture: URL? {
        if unit { return nil }
        if let espnId { return URL(string: "https://a.espncdn.com/i/headshots/nfl/players/full/\(espnId).png") }
        return URL(string: "https://sleepercdn.com/content/nfl/players/thumb/\(id).jpg")
    }
}

extension TeamRef {
    var picture: URL? { avatar.flatMap { URL(string: $0) } }
}
