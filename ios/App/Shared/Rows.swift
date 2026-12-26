import Design
import Screens
import Slices
import SwiftUI

/// Opens a tray. What is in it reads as one sentence, `said`.
struct Opens<Label: View>: View {
    let route: Route
    let said: String
    @ViewBuilder let label: Label
    @Environment(AppModel.self) private var app

    init(_ route: Route, said: String, @ViewBuilder label: () -> Label) {
        self.route = route
        self.said = said
        self.label = label()
    }

    var body: some View {
        Button {
            app.trail.open(route)
        } label: {
            label.frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle())
        }
        .buttonStyle(.row)
        .accessibilityLabel(said)
        .accessibilityIdentifier("open \(route.path)")
    }
}

/// A row that is only a way to somewhere.
struct Onward: View {
    let title: String
    let route: Route
    let said: String

    init(_ title: String, to route: Route, said: String? = nil) { (self.title, self.route, self.said) = (title, route, said ?? title) }

    var body: some View {
        Opens(route, said: said) {
            HStack {
                Text(title).textRole(.rowName)
                Spacer(minLength: 8)
                IconImage(.forward, size: 18)
            }
            .toned(.accent)
        }
    }
}

struct Face: View {
    let player: PlayerRef
    var size: CGFloat = 36

    var body: some View {
        PlayerAvatar(player.picture, name: player.name, isDefense: player.unit, size: size)
    }
}

struct Crest: View {
    let team: TeamRef
    var size: CGFloat = 28

    var body: some View {
        Avatar(team.avatar.flatMap { URL(string: $0) }, name: team.name, size: size)
    }
}

/// A player with a line under his name and a figure at the end, opening his tray unless told another.
struct PlayerLine<Figures: View>: View {
    private let player: PlayerRef
    private let tag: String
    private let detail: String?
    private let note: String?
    private let route: Route
    private let said: [String?]
    private let figures: Figures
    @Environment(\.dynamicTypeSize) private var size

    /// `said` is what comes after his name. `note` is a sentence, across the row under the rest.
    init(_ player: PlayerRef, tag: String? = nil, detail: String?, note: String? = nil, opens route: Route? = nil, said: [String?], @ViewBuilder figures: () -> Figures) {
        self.player = player
        self.tag = tag ?? player.pos
        self.detail = detail
        self.note = note
        self.route = route ?? .player(player.id)
        self.said = said
        self.figures = figures()
    }

    var body: some View {
        Opens(route, said: Spoken.sentence([player.spoken] + said)) {
            VStack(alignment: .leading, spacing: 4) {
                line
                if let note { Text(note).detailed().fixedSize(horizontal: false, vertical: true).padding(.leading, size.isAccessibilitySize ? 0 : 46) }
            }
        }
    }

    private var line: some View {
        Beside {
            HStack(spacing: 10) {
                Face(player: player)
                VStack(alignment: .leading, spacing: 2) {
                    Text(player.name).textRole(.rowName)
                    Beside(spacing: 6) {
                        PosTag(tag)
                        if let injury = player.injury { Tag(injury, tone: player.out ? .neg : .warn) }
                        if let detail { Text(Wrap.facts(detail)).textRole(.rowDetail).foregroundStyle(Color.ink(.detail)) }
                    }
                }
            }
            if !size.isAccessibilitySize { Spacer(minLength: 0) }
            VStack(alignment: size.isAccessibilitySize ? .leading : .trailing, spacing: 2) { figures }
                .fixedSize(horizontal: !size.isAccessibilitySize, vertical: false)
        }
    }
}
