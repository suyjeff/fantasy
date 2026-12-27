import Design
import Screens
import Slices
import SwiftUI

/// The bar's button that sends the week's ranking, as a picture or as a link that opens the week on the web. Nothing is
/// uploaded for either.
struct ShareRanking: View {
    let slice: RevealSlice
    let teams: [RevealTeam]
    @State private var picture: UIImage?

    var body: some View {
        Menu {
            if let picture {
                let image = Image(uiImage: picture)
                ShareLink(item: image, message: Text(title), preview: SharePreview(title, image: image)) { Text("Share Picture") }
            } else {
                Button("Share Picture") {}.disabled(true)
            }
            if let link = slice.link.flatMap({ URL(string: $0) }) {
                ShareLink(item: link, message: Text(title)) { Text("Share Link") }
            }
        } label: {
            Label("Share", icon: .share)
        }
        .task { await draw() }
    }

    private var title: String { "\(slice.league) · Power Rank, Week \(slice.week ?? 0)" }

    private func draw() async {
        await PicturesAhead.read(teams.compactMap { $0.team.avatar.flatMap { URL(string: $0) } })
        if Task.isCancelled { return }
        // The same picture whoever sends it: dark as the reveal is, and at the usual type size.
        let renderer = ImageRenderer(content: RankingCardView(slice: slice, teams: teams).accent(.violet).environment(\.colorScheme, .dark).environment(\.dynamicTypeSize, .large))
        renderer.scale = 3
        renderer.isOpaque = true
        picture = renderer.uiImage
    }
}

/// The picture of a ranking, for a chat: nobody's row is marked, since everyone reads the same one.
private struct RankingCardView: View {
    let slice: RevealSlice
    let teams: [RevealTeam]

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text("\(slice.league) · Week \(slice.week ?? 0)").detailed()
                Text("Power Rank").textRole(.trayTitle)
            }
            VStack(spacing: 0) {
                ForEach(teams, id: \.team.id) { team in
                    RankRow(team: team, marked: false, last: RevealStage.isLast(team.rank, of: teams.count))
                }
            }
            .background(Color.panel)
            .clipShape(.rect(cornerRadius: 24, style: .continuous))
            Text("ff.sujeff.com").detailed()
        }
        .padding(18)
        .frame(width: 390, alignment: .leading)
        .background(Color.black)
    }
}
