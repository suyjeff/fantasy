import Design
import SwiftUI

struct ScoresPage: View {
    var body: some View {
        Panel("A score, by kind") {
            LabeledContent("Final") { ScoreText("97.4", .final) }
            LabeledContent("Live") { ScoreText("88.1", .live) }
            LabeledContent("Projected") { ScoreText("104.2", .projected) }
            LabeledContent("Banked") { ScoreText("61.0", .banked) }
        }
        .labeledContentStyle(.figure)
        Panel("Large") {
            ScoreText("88.1", .live, role: .heroScore)
            ScoreText("104.2", .projected, role: .heroScore)
        }
        Panel("A player's week") {
            LabeledContent("Before kickoff") { WeekScore(WeekState(kind: .projected, value: "14.1", projected: "14.1")) }
            LabeledContent("Playing") {
                WeekScore(WeekState(kind: .live, value: "8.0", projected: "14.1", clock: "Q3 4:10", heading: "13.2"))
            }
            LabeledContent("Over") {
                WeekScore(WeekState(kind: .final, value: "9.6", projected: "20.4", delta: "−10.8", deltaTone: .neg))
            }
        }
        .labeledContentStyle(.figure)
        Panel("Against the projection") {
            ScoredVs(scored: "9.6", projected: "20.4")
            ScoredVs(scored: nil, projected: "14.1")
        }
    }
}

struct FiguresPage: View {
    var body: some View {
        Panel("Tiles") {
            StatGrid([
                StatItem("Scoring", "118.4", unit: "pts/wk", note: .versus("+6.2", .pos, "average")),
                StatItem("Power Rank", "4th", note: .badge("Up 2", .pos)),
                StatItem("Playoffs", "64%", note: .plain("Sixth seed"), share: 0.64),
                StatItem("Lineup", "−3.1", unit: "pts", note: .badge("1 swap", .warn), tone: .neg),
                StatItem("Next bye", "–", unit: "week", note: .versus("0.0", .neutral, "average")),
            ])
        }
        Panel("Figures") {
            Figure("Projected", "104.2", unit: "pts", detail: "Range 88 to 121", size: .hero)
            Figure("Your gain", "+3.2", unit: "pts/wk", size: .large, tone: .pos)
            Figure("Suggested bid", "$14")
        }
        Panel("Changes") {
            Versus("−2.4", .neg, "last week")
            HStack(spacing: 16) {
                Delta("+1.8", .pos)
                Delta("−0.6", .neg)
                Delta("0.0", .neutral)
            }
        }
        Panel("Sentences") {
            Sentences([
                [.words("Adds "), .figure("+3.2", .pos), .words(" a week at receiver.")],
                [.words("Costs "), .figure("−1.1", .neg), .words(" a week at running back until week 9.")],
            ])
        }
        Panel("A label and its value") {
            LabeledContent("Record", value: "8-3")
            LabeledContent("Points against", value: "1,204.6")
        }
        .labeledContentStyle(.figure)
    }
}

struct MetersPage: View {
    var body: some View {
        Panel("Win odds") {
            HStack {
                Text("Marlow 64%").textRole(.rowDetail)
                Spacer()
                Text("Quill 36%").textRole(.rowDetail)
            }
            WinBar(0.64, first: ("Marlow", "64%"), second: ("Quill", "36%"))
            WinBar(0.01, first: ("Marlow", "1%"), second: ("Quill", "99%"))
        }
        Panel("Shares") {
            Meter(7, of: 10, label: "Starters set")
            Meter(3, of: 10, tone: .pos, label: "Games won")
            Meter(9, of: 10, tone: .neg, label: "Budget spent")
        }
        Panel("Either side of even") {
            LabeledContent("+18") { CenterMeter(0.36).frame(width: 96) }.accessibilityLabel("18 above even")
            LabeledContent("−30") { CenterMeter(-0.6).frame(width: 96) }.accessibilityLabel("30 below even")
        }
        .labeledContentStyle(.figure)
        Panel("Would they?") {
            odds("Very likely", 82, .pos)
            odds("Possible", 41, .mid)
            odds("Long shot", 14, .warn)
            odds("No chance", 1, .neg)
        }
        Panel("Tags") {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 6) { positions }.fixedSize()
                VStack(alignment: .leading, spacing: 6) { positions }
            }
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 6) { tags }.fixedSize()
                VStack(alignment: .leading, spacing: 6) { tags }
            }
        }
    }

    private func odds(_ word: String, _ index: Double, _ tone: OddsTone) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            OddsWord(word, tone)
            OddsMeter(index, tone).frame(maxWidth: 160)
        }
    }

    @ViewBuilder private var positions: some View {
        ForEach(["QB", "RB", "WR", "TE", "K", "DEF"], id: \.self) { PosTag($0) }
    }

    @ViewBuilder private var tags: some View {
        Tag("4th of 12", tone: .pos)
        Tag("Out", tone: .neg)
        Tag("1 swap", tone: .warn, symbol: "arrow.up.arrow.down")
        Tag("Yours", tone: .accent)
        Tag("Bye")
    }
}

struct ChartsPage: View {
    private let scores = [18.2, 9.6, 22.4, 14.0, 27.1, 6.3, 19.8, 24.5]
    private let projections = [15.0, 16.2, 15.8, 17.0, 16.4, 18.1, 15.9, 17.7]
    private let changes = [1.2, -0.8, 2.6, 0.4, -3.1, 1.9, -0.2, 3.3]

    var body: some View {
        Panel("Beside a figure") {
            LabeledContent("Last 8") {
                HStack(spacing: 12) {
                    Sparkline("Points by week", weeks(scores, projections))
                    Text("17.7").textRole(.rowFigure)
                }
            }
        }
        .labeledContentStyle(.figure)
        Panel("Points by week", footnote: "Bars are what he scored. Dots are what was projected.") {
            WeekBars("Points by week", weeks(scores, projections))
        }
        Panel("Change by week") {
            WeekBars("Change by week", weeks(changes), signed: true)
        }
        Panel("One week picked") {
            WeekBars("Points by week", weeks(scores), selected: 5)
            ScoredVs(scored: "27.1", projected: "16.4")
        }
    }

    private func weeks(_ values: [Double], _ projected: [Double]? = nil) -> [WeekValue] {
        values.enumerated().map { index, value in WeekValue(week: index + 1, value: value, projected: projected?[index]) }
    }
}
