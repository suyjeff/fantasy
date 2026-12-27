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
    /// Why he may not play is on its corner, as an injury report's letter so it keeps off the words beside it, unless it is said
    /// there.
    var marked = true

    var body: some View {
        PlayerAvatar(
            player.picture, name: player.name, isDefense: player.unit, size: size, status: marked ? player.injury.map { PlayerAvatar.Status($0.uppercased() == "OUT" ? "O" : $0, out: player.out) } : nil)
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
            ListRow(player.name, note: note) {
                Face(player: player)
            } detail: {
                Beside(alignment: .firstTextBaseline, spacing: 6) {
                    PosTag(tag)
                    if let detail { RowNote(detail) }
                }
            } figures: {
                figures
            }
        }
    }
}

/// A team in a list: its place, its name with a line under it, and a figure, opening its tray.
struct TeamLine<Trailing: View>: View {
    var place: Int?
    let team: TeamRef
    let detail: String
    var said: [String?] = []
    @ViewBuilder let figures: Trailing
    @ScaledMetric(relativeTo: .body) private var places = 24.0

    var body: some View {
        Opens(.team(team.id), said: Spoken.sentence([place.map(Figures.place), team.name, team.mine ? "your team" : nil, detail.replacingOccurrences(of: " · ", with: ", ")] + said)) {
            HStack(spacing: 10) {
                if let place { Text("\(place)").textRole(.rowFigure).foregroundStyle(Color.ink(.detail)).frame(minWidth: places, alignment: .trailing) }
                ListRow(team.name) {
                    Crest(team: team, size: 36)
                } detail: {
                    Beside(alignment: .firstTextBaseline, spacing: 6) {
                        if team.mine { Tag("You", tone: .accent) }
                        if !detail.isEmpty { RowNote(detail) }
                    }
                } figures: {
                    figures
                }
            }
        }
    }
}

/// Whoever won it all, on the deep card, with how.
struct ChampionCard: View {
    let team: TeamRef
    var line: String?

    var body: some View {
        HeroPanel {
            Opens(.team(team.id), said: Spoken.sentence(["\(team.name) won the title", line])) {
                VStack(spacing: 10) {
                    Crest(team: team, size: 80)
                    Tag("Champion", tone: .accent, icon: .league)
                    Text(team.mine ? "You Won It All" : team.name).textRole(.trayTitle)
                    if let line { Text(line).detailed() }
                }
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 8)
            }
        }
    }
}
