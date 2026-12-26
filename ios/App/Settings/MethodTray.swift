import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// What the model does, in the order it does it, and how far to trust it.
struct MethodTray: View {
    let league: League

    var body: some View {
        Asked(league, about: .method) {
            try await league.ask(.method)
        } content: { slice in
            TrayPage("How It Works", shows: .method) {
                Panel {
                    Lines(Array(slice.steps.enumerated())) { index, step in
                        VStack(alignment: .leading, spacing: 4) {
                            Beside(alignment: .firstTextBaseline) {
                                Text("\(index + 1). \(step.title)").textRole(.sectionHeader).frame(maxWidth: .infinity, alignment: .leading)
                                if let figure = step.figure { Text(figure).textRole(.detailFigure).foregroundStyle(Color.ink(.detail)) }
                            }
                            Text(step.text).textRole(.rowName).fixedSize(horizontal: false, vertical: true)
                        }
                        .padding(.vertical, 4)
                        .accessibilityElement(children: .combine)
                    }
                }
                Panel("How Far to Trust It") {
                    Lines(slice.trust) { Text($0).textRole(.rowDetail).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading) }
                }
            }
        }
    }
}
