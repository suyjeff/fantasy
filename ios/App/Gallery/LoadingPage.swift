import Design
import SwiftUI

/// What is there while a league is read: the drawings of a page that is pulled, at moments of each, and the icon that opens one.
struct LoadingPage: View {
    @State private var icon = Icon.league
    @State private var share = 0.0

    var body: some View {
        ForEach(PullArt.allCases, id: \.self) { art in
            Panel(name(art)) {
                VStack(spacing: 16) {
                    row(art, "Pulled", [0.3, 0.65, 1].map { PullArt.Moment(pulled: $0) })
                    row(art, "Reading", [0.3, 0.55, 0.8].map { PullArt.Moment(pulled: 1, reading: $0) })
                }
            }
        }
        Panel("Opening a League") {
            HStack(spacing: 14) {
                LoadingTile(icon)
                Button("Next Icon") {
                    icon = Icon.allCases[(Icon.allCases.firstIndex(of: icon)! + 1) % Icon.allCases.count]
                    share = min(1, share + 0.1)
                }
                .contentAction()
            }
            LoadingBar(share).padding(.top, 14)
        }
    }

    private func row(_ art: PullArt, _ name: String, _ moments: [PullArt.Moment]) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(name).detailed()
            HStack(spacing: 12) {
                ForEach(Array(moments.enumerated()), id: \.offset) { _, moment in
                    PullDrawing(art, at: moment).aspectRatio(4 / 3, contentMode: .fit).frame(maxWidth: 80)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func name(_ art: PullArt) -> String {
        switch art {
        case .field: "Field"
        case .ball: "Football"
        case .post: "Goal Post"
        }
    }
}
