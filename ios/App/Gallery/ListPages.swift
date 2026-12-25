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
            ShowMore("All 12 teams", to: "Power Rank")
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
        Panel("People") {
            HStack(spacing: 10) {
                Avatar(nil, name: "Tamsin Quill")
                Text("Tamsin Quill").textRole(.rowName)
            }
            HStack(spacing: 10) {
                PlayerAvatar(nil, name: "Corin Vale")
                Text("Corin Vale").textRole(.rowName)
                PosTag("WR")
            }
        }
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
        Panel(
            "Small print",
            footnote: "Odds come from 10,000 plays of the rest of the season. Each play draws every team's score from its lineup, "
                + "its injuries and its byes, then follows your league's own tiebreakers to the title game."
        ) {
            ShowMore("All 48 free agents", to: "Free agents")
        }
    }
}
