import Design
import SwiftUI

struct FiguresPage: View {
    var body: some View {
        Panel("Scores") {
            VStack(alignment: .leading, spacing: 8) {
                ForEach(Design.ScoreKind.allCases, id: \.self) { ScoreText("104.2", $0) }
                ScoreText("88.1", .live, role: .hero)
            }
        }
        Panel("Cells") {
            VStack(spacing: 12) {
                StatCells([StatItem("If you win", ">99%", tone: .pos), StatItem("If you lose", "75%", tone: .neg)], nested: true)
                StatCells([StatItem("If you win", "98%", tone: .warn), StatItem("If you lose", "96%", tone: .warn)], nested: true)
                StatCells([
                    StatItem("Scoring", "118.4", unit: "pts/wk", note: .versus("+6.2", .pos, "average")), StatItem("Power Rank", "4th", note: .badge("Up 2", .pos)),
                ])
                StatCells([StatItem("Next bye", "–", unit: "week", note: .plain("None left"))])
            }
        }
        Panel("Places") { HStack(spacing: 16) { Moved(2).toned(.pos); Moved(-1).toned(.neg) } }
        Panel("Large") { BigFigure("16.0", [.words("pts/wk, "), .figure("+2.7", .pos), .words(" over a free agent")]) }
        Panel("Places Gained and Lost") { HStack(spacing: 16) { Moved(2).toned(.pos); Moved(-1).toned(.neg) } }
        FigureTiles([StatItem("Points gained", "+4.5"), StatItem("Win odds", "+2.3%", tone: .pos)])
        Panel("Side by Side") {
            Comparison([.init("Pts/wk", ["+3.2", "+1.4"], best: 0), .init("Acceptance", ["31%", "64%"], best: 1), .init("Bench", ["0.0", "0.0"], best: nil)], names: ["Trade A", "Trade B"])
        }
        Panel("In a Sentence") {
            ProseText([.words("Adds "), .figure("+3.2", .pos), .words(" a week at receiver and costs "), .figure("−1.1", .neg), .words(" at running back until week 9.")])
        }
    }
}

struct ChartsPage: View {
    @State private var picked: Int? = 5
    private let scored: [WeekValue] = zip([18.2, 9.6, 22.4, 0, 27.1, 6.3, 19.8, 24.5], [15.0, 16.2, 15.8, 0, 16.4, 18.1, 15.9, 17.7]).enumerated()
        .map { WeekValue(week: $0 + 1, value: $1.0, projected: $1.1 == 0 ? nil : $1.1) }
    private let changes: [WeekValue] = [1.2, -0.8, 2.6, 0.4, -3.1, 1.9, -0.2, 3.3].enumerated().map { WeekValue(week: $0 + 10, value: $1) }

    @State private var play: String? = "a"
    /// You at the right end: a touchdown, two field goals through the same posts, and a long gain. Theirs at the left.
    private let marks = [
        FieldMark("a", isMine: true, isScore: true, icon: .touchdown, from: .init(0.62, 0.45), to: .init(0.95, 0.3)), FieldMark("b", isMine: true, isScore: true, icon: .fieldGoal, from: .init(0.8, 0.5), to: .init(0.96, 0.5)),
        FieldMark("c", isMine: true, isScore: true, icon: .fieldGoal, from: .init(0.76, 0.52), to: .init(0.96, 0.52)), FieldMark("d", isMine: true, isScore: false, icon: .bigPlay, from: .init(0.3, 0.55), to: .init(0.58, 0.2)),
        FieldMark("e", isMine: false, isScore: true, icon: .touchdown, from: .init(0.3, 0.5), to: .init(0.05, 0.7)), FieldMark("f", isMine: false, isScore: false, icon: .alert, from: .init(0.7, 0.5), to: .init(0.42, 0.82)),
    ]

    var body: some View {
        Panel("Scores and Big Plays") {
            VStack(spacing: 10) {
                FieldKey(theirs: "Dot Grid", mine: "Dense Tables")
                PlayField(marks, picked: $play, said: "Dense Tables: 3 scores and 1 big play. Dot Grid: 1 score and 1 big play")
            }
        }
        Panel("Points by Week") {
            WeekKey(scored)
        } content: {
            WeekBars("Points by week", scored)
        }
        Panel("Change by Week") { WeekBars("Change by week", changes, signed: true) }
        Panel("One Week Picked") { WeekBars("Points by week", scored, picked: $picked) }
        Panel("Weeks Ahead") {
            VStack(alignment: .leading, spacing: 16) {
                WeekTiles(tiles(13...17))
                WeekTiles(tiles(6...17))
            }
        }
        Panel("Odds and Shares") {
            VStack(spacing: 14) {
                ForEach([0.64, 0.01, 1], id: \.self) { OddsBar($0, mine: .first, teams: ("1", "2")) }
                OddsBar(0.4, mine: nil, teams: ("3", "4"))
                Meter(7, of: 10)
                Meter(3, of: 10, ink: .accent)
                Meter(0, of: 10)
            }
            .padding(.vertical, 8)
        }
    }

    private func tiles(_ weeks: ClosedRange<Int>) -> [WeekTile] {
        weeks.map { week in
            let bye = week == 13
            return WeekTile(
                week: week, opponent: bye ? nil : week % 2 == 0 ? "DAL" : "LV", figure: bye ? "–" : "17.\(week % 10)",
                spoken: bye ? "Week \(week), bye" : "Week \(week), \(week % 2 == 0 ? "Dallas" : "Las Vegas"), 17.\(week % 10) projected")
        }
    }
}

struct WordsPage: View {
    var body: some View {
        VStack(spacing: Card.gap) {
            Banner("Start \(Longest.player) over Jaylen Waddle", icon: .trades, stat: "+2.4", unit: "week 13")
            Banner("Fill your empty flex before Sunday 1:00 PM", icon: .alert, stat: "+11.8", unit: "pts", urgent: true)
            Banner("See the Week 13 Power Rank", icon: .trophy)
        }
        .onPage()
        Panel("Reasons") {
            Reasons([
                Reason("He starts for them in week 9, when their receiver is off.", .pos, claim: "Fills a need"), Reason("They’d give up their best running back.", .neg),
                Reason("He’s questionable with a sore ankle.", .warn), Reason("They last traded in week 4."),
            ])
        }
        Panel("Pills") {
            VStack(alignment: .leading, spacing: 8) {
                FlowOfPills()
                ForEach([("Very likely", Design.Tone.pos), ("Possible", .warn), ("No chance", .neg)], id: \.0) { Pill(odds: $0.0, $0.1) }
                HStack(spacing: 6) { Pill("2 other offers", arrow: .down); Pill("See All", arrow: .forward) }
                TeamPill(Longest.team, id: "7", picture: nil)
                MoneyPill("$186", said: "$186 of FAAB left")
                HStack(spacing: 6) { ForEach(["QB", "RB", "WR", "TE", "FLEX", "K", "DEF"], id: \.self) { SlotPill($0 == "FLEX" ? "FLX" : $0, position: $0) } }
            }
        }
        Panel("Small Print") {
            Footnote(
                "Odds come from 10,000 plays of the rest of the season. Each play draws every team’s score from its lineup, its injuries and its byes, then follows your league’s "
                    + "own tiebreakers to the title game.")
        }
        Panel { EmptyState("No Trades Yet", icon: .trades, detail: "Ideas appear as the search finds them.", actionTitle: "Try Again") {} }
    }
}

struct PicturesPage: View {
    private struct Person: Identifiable {
        let id: Int
        var name = "Jaylen Waddle"
        var team: String?
        var status: FacePicture.Status?
    }
    private let people = [
        Person(id: 1, team: "MIA"), Person(id: 2, name: Longest.player, team: "KC", status: .init("Q", out: false)), Person(id: 3, name: "Šimon Núñez", team: "PIT", status: .init("IR", out: true)),
        Person(id: 4),
    ]

    var body: some View {
        Panel("Players") {
            VStack(alignment: .leading, spacing: 14) {
                HStack(spacing: 14) {
                    ForEach(people) { FacePicture(nil, name: $0.name, team: $0.team, status: $0.status) }
                    FacePicture(nil, name: "Denver", team: "DEN", isDefense: true)
                }
                Overlapped(people) { FacePicture(nil, name: $0.name, team: $0.team) }.said("Several players as one picture")
            }
        }
        Panel("Fantasy Teams") { across(Array(1...12)) { CrestPicture(nil, name: "Dot Grid", id: "\($0)") } }
        Panel("NFL Teams") { across(TeamColor.all) { Jersey($0).grows().said(TeamColor.name($0)) } }
        Panel("Team Defenses") { across(TeamColor.all) { TeamDisc($0).said(TeamColor.name($0)) } }
        Panel("Icons") { across(Icon.allCases) { IconImage($0, size: 24) } }
        Panel("Tabs") { across(Icon.tabs) { Image($0, filled: true).accessibilityHidden(true) } }
        DotGrid().frame(height: 120)
    }

    private func across<Item: Hashable>(_ items: [Item], @ViewBuilder art: @escaping (Item) -> some View) -> some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 44))], spacing: 10) { ForEach(items, id: \.self) { art($0) } }
    }
}
