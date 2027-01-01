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

    private var title: String { "\(slice.league) Power Rank, Week \(slice.week ?? 0)" }

    private func draw() async {
        await PicturesAhead.read(teams.compactMap(\.team.picture))
        // Not while the recap fades in: a picture is drawn on the main thread.
        try? await Task.sleep(for: .milliseconds(600))
        if Task.isCancelled { return }
        // The same picture whoever sends it: in the app's own colours, dark as the reveal is, and at the usual type size.
        let renderer = ImageRenderer(
            content: RankingPicture(slice: slice, teams: teams).themed(.standard).environment(\.colorScheme, .dark).environment(\.dynamicTypeSize, .large))
        renderer.scale = 3
        renderer.isOpaque = true
        picture = renderer.uiImage
    }
}

/// The picture of a ranking, for a chat: nobody's row is filled, since everyone reads the same one.
private struct RankingPicture: View {
    let slice: RevealSlice
    let teams: [RevealTeam]

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            VStack(alignment: .leading, spacing: 0) {
                Text("Power Rank").textRole(.hero)
                Text("\(slice.league), Week \(slice.week ?? 0)").textRole(.body).foregroundStyle(Ink.detail).lineLimit(2)
            }
            .padding(.horizontal, 6)
            VStack(spacing: 0) { ForEach(teams, id: \.team.id) { row($0) } }
                .padding(.horizontal, Card.inset)
                .padding(.vertical, 14)
                .ground(.panel, in: Card.shape)
            Text("ff.sujeff.com").detailed().frame(maxWidth: .infinity)
        }
        .foregroundStyle(Ink.words)
        .padding(.horizontal, Card.margin)
        .padding(.top, 24)
        .padding(.bottom, 18)
        .frame(width: 390)
        .background(Ink.page)
    }

    private func row(_ team: RevealTeam) -> some View {
        ListRow(team.team.name, place: team.rank, detail: RevealWords.line(team)) {
            Crest(team: team.team)
        } figures: {
            Text(team.score.text).textRole(.figure)
            if team.move != 0 { Moved(team.move).toned(team.move > 0 ? .pos : .neg) }
        }
    }
}
