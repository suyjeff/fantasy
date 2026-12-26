import Design
import Foundation
import Slices

// Slices and Design both have a figure, a tone and a kind of score. In a view the plain names are the drawn ones.
typealias Figure = Design.Figure
typealias Tone = Design.Tone
typealias ScoreKind = Design.ScoreKind

extension Slices.Tone {
    var drawn: Tone { Tone(rawValue: rawValue) ?? .neutral }
}

extension OddsRead {
    /// The band its word stands for.
    var band: OddsTone {
        switch tone {
        case .pos: .pos
        case .neutral, .accent: .mid
        case .warn: .warn
        case .neg: .neg
        }
    }
}

extension Slices.ScoreKind {
    var drawn: ScoreKind { ScoreKind(rawValue: rawValue) ?? .final }
}

extension ScoreText {
    init(_ score: Score, role: TypeRole = .rowFigure) { self.init(score.value.text, score.kind.drawn, role: role) }
}

extension Score {
    /// "Projected 19.6", "Live, 7.4 so far".
    var spoken: String { kind.drawn.spoken(value.text) }
}

extension Reason {
    init(_ line: ReasonLine) { self.init(line.text, line.tone.drawn, claim: line.label) }
    /// What a team is good or bad at.
    init(_ fact: Fact) {
        let unit = fact.unit == .rank ? "" : " \(fact.unit.rawValue)"
        self.init([fact.value.text + unit, fact.detail].filter { !$0.isEmpty }.joined(separator: " · "), fact.good ? .pos : .neg, claim: fact.label)
    }
}

extension PlayerRef {
    /// "Jayden Daniels, quarterback, questionable".
    var spoken: String {
        let injury = injury.map { $0 == "Q" ? "questionable" : $0 == "D" ? "doubtful" : $0 == "IR" ? "injured reserve" : $0.lowercased() }
        return Spoken.sentence([name, unit ? nil : Spoken.position(pos), injury])
    }

    var picture: URL? {
        URL(string: unit ? "https://sleepercdn.com/images/team_logos/nfl/\(id.rawValue.lowercased()).png" : "https://sleepercdn.com/content/nfl/players/thumb/\(id).jpg")
    }
}
