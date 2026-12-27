import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// What the model does, a card for each step in the order it does them, and how far to trust it.
struct MethodTray: View {
    let league: League

    var body: some View {
        Asked(league, about: .method) {
            try await league.ask(.method)
        } content: { slice in
            TrayPage("How It Works", shows: .method) {
                ForEach(Array(slice.steps.enumerated()), id: \.offset) { index, step in
                    Panel("\(index + 1). \(step.title)") {
                        if let figure = step.figure { Text(figure) }
                    } content: {
                        Text(step.text).textRole(.prose).fixedSize(horizontal: false, vertical: true)
                    }
                }
                Panel("Accuracy") { Reasons(slice.trust.map { Reason($0) }) }
            }
        }
    }
}
