import Design
import Screens
import Slices
import SwiftUI

/// Who a sheet is about: a name as large as it goes, a line or two under it, and a picture at the end.
struct Identity<Picture: View, Marks: View>: View {
    let name: String
    let lines: [String]
    let said: [String?]
    @ViewBuilder let picture: Picture
    @ViewBuilder let marks: Marks
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        let stacked = size.isAccessibilitySize
        let layout = stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 12)) : AnyLayout(HStackLayout(spacing: 12))
        layout {
            if stacked { picture }
            VStack(alignment: .leading, spacing: 0) {
                PosterName(name: name).padding(.bottom, 6)
                ForEach(lines, id: \.self) { Text($0).textRole(.prose).foregroundStyle(Ink.detail).fixedSize(horizontal: false, vertical: true) }
                marks.padding(.top, 8)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if !stacked { picture }
        }
        .padding(.leading, 6)
        .said(Spoken.sentence([name] + said))
    }
}

/// A name in the largest size that breaks it only between words. A long one starts smaller.
private struct PosterName: View {
    let name: String
    @Environment(\.legibilityWeight) private var legibility

    var body: some View {
        ViewThatFits(in: .horizontal) {
            ForEach([42, 34, 27, 22].dropFirst(name.count > 24 ? 2 : name.count > 16 ? 1 : 0), id: \.self) { written(CGFloat($0)) }
        }
    }

    /// As wide as its longest word, to be measured by, and in as many lines as it takes.
    private func written(_ size: CGFloat) -> some View {
        ZStack(alignment: .topLeading) {
            VStack(spacing: 0) { ForEach(words.indices, id: \.self) { Text(words[$0]).fixedSize() } }.frame(height: 0).hidden()
            Text(name).fixedSize(horizontal: false, vertical: true).frame(idealWidth: 0, maxWidth: .infinity, alignment: .leading)
        }
        .font(.custom(FontFace.display.postScriptName(legibility == .bold ? .bold : TypeRole.poster.weight), size: size, relativeTo: .largeTitle))
    }

    private var words: [String] { name.replacingOccurrences(of: "-", with: "- ").split(separator: " ").map(String.init) }
}

/// A player at the top of a sheet in his NFL team's colour (`inTeamColour`), over a few figures about him.
struct PlayerHead: View {
    let player: PlayerRef
    /// "On your team", "Free agent".
    let whose: String
    var status: String?
    let cells: [StatItem]
    @State private var width: CGFloat = 0

    var body: some View {
        let about = PlayerWords.about(player, team: TeamColor.name)
        HeroBlock {
            Identity(name: player.name, lines: [about, whose], said: [Spoken.position(player.pos), player.nfl.map(TeamColor.name), whose, status]) {
                FacePicture(player.picture, name: player.name, team: player.nfl, isDefense: player.unit, size: width > 0 && width < 300 ? 104 : 132, plain: true)
            } marks: {
                if let status { Pill(status, tone: player.out ? .neg : .warn, icon: .alert) }
            }
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
            if !cells.isEmpty { StatCells(cells).padding(.top, 18) }
        }
    }
}

extension View {
    /// A whole sheet in a player's NFL team's colour, or in the app's own when he has no team.
    func inTeamColour(of player: PlayerRef) -> some View { modifier(TeamThemed(team: player.nfl)) }
}

private struct TeamThemed: ViewModifier {
    let team: String?
    @Environment(\.theme) private var theme

    func body(content: Content) -> some View { content.themed(team.map(Theme.team) ?? theme) }
}
