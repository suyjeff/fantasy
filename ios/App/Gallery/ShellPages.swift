#if TEST_LEAGUES
import Design
import SwiftUI

/// What a page and a sheet are made of.
struct CardsPage: View {
    var body: some View {
        HeroBlock {
            Text(Longest.player).textRole(.hero).minimumScaleFactor(0.7)
            Text("Wide receiver, Kansas City").detailed()
            StatCells([StatItem("Projected", "17.4", unit: "pts"), StatItem("Average", "15.1"), StatItem("Position rank", "WR12")]).padding(.top, 16)
        }
        Panel("Your Lineup") {
            Text("Projected")
        } content: {
            Text("A card, with a title and what stands at its other end.").textRole(.body)
            Text("A box of its own on it.").textRole(.body).boxed().padding(.top, 12)
        }
        Panel("A Title Too Long for What Is Beside It") {
            MenuWords("Rest of season").menuInLine()
        } content: {
            Text("The two go one under the other.").textRole(.body)
        }
        Panel("Strengths", badge: .init(.strength, .pos)) {} content: { Text("Two cards that say opposite things of the same kind.").textRole(.body) }
        Panel("Weaknesses", badge: .init(.weakness, .neg)) {} content: { Text("The badge is the only difference.").textRole(.body) }
        GroupTitle("Other Matchups") { Text("Week 13") }
        VStack(spacing: 0) {
            ForEach(0..<3) { index in
                ListRow("A row of a long list", detail: "\(index + 1) of 3") {} figures: {}.cardRow(first: index == 0, last: index == 2)
            }
        }
        PageHead { Text("What stands on the page over a list.").detailed() }
    }
}

/// The one row every list is made of, and what goes in it.
struct RowsPage: View {
    var body: some View {
        Panel("Players") {
            ListRow(Longest.player, detail: "at DAL, Sunday 4:25 PM", note: "He starts for them in week 9, when their receiver is off.") {
                FacePicture(nil, name: Longest.player, team: "KC", status: .init("Q", out: false))
            } figures: {
                RowFigures("17.4", unit: "pts/wk", tone: .pos)
            }
            ListRow("Jaylen Waddle", detail: "vs ATL, Final") { FacePicture(nil, name: "Jaylen Waddle", team: "MIA") } figures: { RowFigures("9.6", under: "12.1") }
            ListRow("Denver", detail: "Bye") { FacePicture(nil, name: "Denver", team: "DEN", isDefense: true) } figures: { RowFigures("–") }
        }
        Panel("Teams") {
            ListRow("Marlow Mudlarks", place: 1, detail: "Rowan Ashby", mine: true) { CrestPicture(nil, name: "Marlow Mudlarks", id: "1") } figures: { RowFigures("64%", under: "8-3") }
            Cutoff("Top 6 make the playoffs")
            ListRow(Longest.team, place: 12, detail: "Bartholomew Featherstone") { CrestPicture(nil, name: Longest.team, id: "2") } figures: { RowFigures("31%", under: "6-5") }
        }
        Panel("Runs of Games") {
            ForEach([4, 3, 2, 1, 0], id: \.self) { wins in
                ListRow("\(wins)-\(4 - wins)") { GamesBadge(wins: wins, losses: 4 - wins) } detail: {} figures: {}
            }
        }
        Panel("Figures") {
            FigureRow("Projected", "104.2", unit: "pts")
            FigureRow("Your gain", "+3.2", unit: "pts/wk", tone: .pos)
            FigureRow("Suggested bid", "$14")
        }
    }
}

/// Two things against each other.
struct PairsPage: View {
    var body: some View {
        ForEach([side(true, .live), side(true, .projected), side(true, .final)], id: \.kind) { mine in
            ScorePair(mine, side(false, mine.kind)).onPage().said("\(mine.spoken), against \(side(false, mine.kind).spoken)")
        }
        ForEach([ScoreKind.live, .final], id: \.self) { kind in ScorePair(side(true, kind), side(false, kind), small: true).onPage().said("The same, smaller") }
        Panel("Marks") {
            VStack(spacing: 12) {
                pair(.swap)
                pair(.gold(.trophy), mine: nil)
                pair(.none)
            }
        }
        Pair(.small, mine: .second) { place in Outward { Text(place == .first ? "From here" : "In from here").textRole(.body) } }.onPage()
    }

    private func pair(_ mark: PairMark, mine: PairPlace? = .first) -> some View {
        Pair(.inset, mine: mine, mark: mark) { place in
            Text(place == .first ? "You get" : "You send").textRole(.label)
            Text(place == .first ? Longest.player : "J. Waddle").textRole(.body)
        }
    }

    private func side(_ mine: Bool, _ kind: Design.ScoreKind) -> ScoreSide {
        let isLive = kind == .live, isOver = kind == .final
        return ScoreSide(
            id: mine ? "1" : "2", name: mine ? "Marlow Mudlarks" : Longest.team, picture: nil, mine: mine, score: mine ? "88.1" : "104.2", kind: kind,
            won: isOver && !mine, expected: isLive ? "121.4" : nil, odds: isOver ? nil : mine ? "28%" : "72%",
            chance: isOver ? nil : mine ? 0.28 : 0.72)
    }
}
#endif
