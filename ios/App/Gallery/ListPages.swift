import Design
import SwiftUI

private struct Team: Identifiable {
    let id: Int
    let name: String
    let manager: String
    let figures: [String: String]
}

private let teams = [
    Team(id: 1, name: "Marlow Mudlarks", manager: "Rowan Ashby", figures: ["rating": "81", "scoring": "118.4", "record": "8-3", "change": "+2"]),
    Team(id: 2, name: "Quill & Sons", manager: "Tamsin Quill", figures: ["rating": "77", "scoring": "115.0", "record": "9-2", "change": "0"]),
    Team(id: 3, name: "The Extraordinarily Long Team Name", manager: "Bartholomew Featherstone", figures: ["rating": "74", "scoring": "109.7", "record": "6-5", "change": "−1"]),
    Team(id: 4, name: "Fennel Street", manager: "Šimon Núñez", figures: ["rating": "69", "scoring": "104.2", "record": "5-6", "change": "−1"]),
]

struct TablePage: View {
    @State private var chosen = "scoring"
    @State private var opened: String?

    var body: some View {
        Panel("Two figures and a menu") {
            FigureTable(
                teams, columns: columns, chosen: $chosen, name: { $0.name }, detail: { $0.manager }, open: { opened = $0.name }
            ) { team in
                Avatar(nil, name: team.name)
            }
        }
        Panel("Without a menu") {
            FigureTable(Array(teams.prefix(2)), columns: Array(columns.prefix(2)), chosen: .constant("rating"), name: { $0.name })
        }
    }

    private var columns: [FigureColumn<Team>] {
        [
            FigureColumn("rating", "Rating") { $0.figures["rating"] ?? "–" },
            FigureColumn("scoring", "Scoring", unit: "pts/wk") { $0.figures["scoring"] ?? "–" },
            FigureColumn("record", "Record") { $0.figures["record"] ?? "–" },
            FigureColumn("change", "Change", tone: { $0.id == 1 ? .pos : $0.id == 2 ? .neutral : .neg }) { $0.figures["change"] ?? "–" },
        ]
    }
}

struct WordsPage: View {
    var body: some View {
        Panel("Reasons") {
            Reasons([
                Reason("He starts for them in week 9, when their receiver is off.", .pos, claim: "Fills a need"),
                Reason("They'd give up their best running back.", .neg),
                Reason("He's questionable with a sore ankle.", .warn),
                Reason("They last traded in week 4."),
            ])
        }
        Panel("Notes") {
            Callout(.insight, title: "Start Corin Vale", "He's projected 2.4 more than your flex.", actionTitle: "Swap them") {}
            Callout(.howTo, "Tap a slot to compare who could fill it.")
        }
        InsightCard(.tip) { Text("Something worth doing, on a tint of its own.").textRole(.prose) }
        InsightCard(.alert, urgent: true) { Text("Something that won't wait: a starter is out.").textRole(.prose) }
        Panel(
            "Small print",
            footnote: "Odds come from 10,000 plays of the rest of the season. Each play draws every team's score from its lineup, "
                + "its injuries and its byes, then follows your league's own tiebreakers to the title game."
        ) {}
    }
}

/// The one row every list is made of, and what goes in it.
struct RowsPage: View {
    var body: some View {
        Panel("Players") {
            ListRow("Corin Vale") {
                PlayerAvatar(nil, name: "Corin Vale")
            } detail: {
                HStack(spacing: 6) {
                    PosTag("WR")
                    RowNote("vs ATL · Sun 1:00")
                }
            } figures: {
                RowFigures("17.4", under: "+3.2")
            }
            ListRow("Tamsin Quill-Featherstonehaugh", note: "He starts for them in week 9, when their receiver is off.") {
                PlayerAvatar(nil, name: "Tamsin Quill", status: .init("Q", out: false))
            } detail: {
                HStack(spacing: 6) {
                    PosTag("RB")
                    RowNote("at DAL")
                }
            } figures: {
                RowFigures("9.6", under: "12.1")
            }
            ListRow("Rowan Ashby") {
                PlayerAvatar(nil, name: "Rowan Ashby", status: .init("IR", out: true))
            } detail: {
                PosTag("TE")
            } figures: {
                RowFigures("–")
            }
        }
        Panel("Teams") {
            ListRow("Marlow Mudlarks", detail: "8-3 · Rowan Ashby") { Avatar(nil, name: "Marlow Mudlarks") } figures: { RowFigures("64%", under: "+4", tone: .pos) }
            PlayoffLine()
            ListRow("The Extraordinarily Long Team Name That Goes On", detail: "6-5 · Bartholomew Featherstone") { Avatar(nil, name: "The Long") } figures: { RowFigures("31%") }
        }
        Panel("Without a picture") {
            ListRow("DAL at PHI", detail: "Yours: Vale, Ashby") {} figures: { GameStateTag(.live, clock: "Q3 4:10") }
        }
    }
}

/// The deep card a screen opens with, and two sides against each other.
struct CardsPage: View {
    var body: some View {
        HeroPanel("Your Matchup") {
            Faceoff { place in
                let first = place == .first
                VStack(spacing: 2) {
                    Avatar(nil, name: first ? "Marlow Mudlarks" : "Quill & Sons", size: 52).padding(.bottom, 6)
                    Text(first ? "Marlow Mudlarks" : "Quill & Sons").textRole(.rowName)
                    Text(first ? "8-3" : "9-2").detailed()
                    Spacer(minLength: 4)
                    ScoreText(first ? "88.1" : "104.2", first ? .live : .projected, role: .heroScore)
                }
            }
            WinBar(0.64, first: ("Marlow", "64%"), second: ("Quill", "36%"))
        }
        HeroPanel {
            StatGrid([StatItem("Projected", "118.4", unit: "pts", note: .badge("1 swap", .warn)), StatItem("Playoffs", "64%", share: 0.64)])
        }
        GroupTitle("A name over several cards")
        Panel {
            Faceoff { place in
                VStack(spacing: 6) {
                    Avatar(nil, name: place == .first ? "Fennel Street" : "Marlow", size: 48)
                    Text(place == .first ? "Fennel Street" : "Marlow Mudlarks").textRole(.rowName)
                    Text("50% to win").detailed()
                }
            }
        }
        PageHead {
            ActionRow {
                Button {} label: { Label("Edit", icon: .edit) }
                Button {} label: { Label("Compare", icon: .compare) }
                Button {} label: { Label("Share", icon: .share) }
            }
        }
    }
}
