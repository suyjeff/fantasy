import Design
import Screens
import Slices
import SwiftUI

/// Opens a tray. What is in it reads as one sentence, `said`.
struct Opens<Label: View>: View {
    private let route: Route
    private let said: String
    private let press: Press
    private let label: Label
    @Environment(AppModel.self) private var app

    /// A row by default; a box of its own is pressed as a `.tile`.
    init(_ route: Route, said: String, press: Press = .row, @ViewBuilder label: () -> Label) {
        self.route = route
        self.said = said
        self.press = press
        self.label = label()
    }

    var body: some View {
        Button {
            app.trail.open(route)
        } label: {
            label.frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle())
        }
        .buttonStyle(press.first { app.league?.ahead(of: route) })
        .accessibilityLabel(said)
        .accessibilityIdentifier("open \(route.path)")
    }
}

/// A card that is only a way to somewhere: what is there, and what it is for.
struct Onward: View {
    private enum Way {
        case route(Route)
        /// To a page that is no route, and what the UI tests call it.
        case action(String, () -> Void)
    }

    private let title: String
    private let detail: String?
    private let way: Way

    init(_ title: String, detail: String? = nil, to route: Route) { (self.title, self.detail, way) = (title, detail, .route(route)) }
    init(_ title: String, detail: String? = nil, id: String, action: @escaping () -> Void) { (self.title, self.detail, way) = (title, detail, .action(id, action)) }

    var body: some View {
        let said = Spoken.sentence([title, detail])
        Panel(inset: 16) {
            switch way {
            case .route(let route): Opens(route, said: said) { words }
            case .action(let id, let action):
                Button(action: action) { words.frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle()) }
                    .buttonStyle(.row)
                    .accessibilityLabel(said)
                    .accessibilityIdentifier(id)
            }
        }
    }

    private var words: some View { Signpost(title, detail: detail, end: .forward) }
}

/// What a card is about in a line or two, with an icon before it or after, on a card with nothing else.
struct Signpost: View {
    private let title: String
    private let detail: String?
    private let icon: Icon?
    private let end: Icon?

    init(_ title: String, detail: String? = nil, icon: Icon? = nil, end: Icon? = nil) { (self.title, self.detail, self.icon, self.end) = (title, detail, icon, end) }

    var body: some View {
        HStack(spacing: 12) {
            if let icon { IconDisc(icon, size: 40) }
            VStack(alignment: .leading, spacing: 0) {
                Text(title).textRole(.body)
                if let detail { Text(detail).detailed() }
            }
            .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            if let end { IconImage(end, size: 18).foregroundStyle(Ink.detail) }
        }
        .multilineTextAlignment(.leading)
        .padding(.horizontal, 6)
    }

    /// The card, for one that is pressed whole or not at all.
    func signCard() -> some View {
        frame(maxWidth: .infinity, minHeight: 44).padding(16).ground(.panel, in: RoundedRectangle(cornerRadius: Card.radius, style: .continuous))
    }
}

struct Face: View {
    let player: PlayerRef
    var size: CGFloat = 40
    /// Why he may not play is on its corner, by an injury report's letter, unless it is said beside it.
    var marked = true

    var body: some View {
        FacePicture(
            player.picture, name: player.name, team: player.nfl, isDefense: player.unit, size: size,
            status: marked ? player.injury.map { FacePicture.Status($0.uppercased() == "OUT" ? "O" : $0, out: player.out) } : nil)
    }
}

/// Two players as one picture, as wide as one alone: the first over the second, from corner to corner.
struct TwoFaces: View {
    let front: PlayerRef
    let back: PlayerRef
    var size: CGFloat = 40

    var body: some View { Corners(front: front, back: back, size: size).grows().accessibilityHidden(true) }

    private struct Corners: View {
        let front: PlayerRef
        let back: PlayerRef
        let size: CGFloat
        @ScaledMetric(relativeTo: .body) private var scale = 1.0

        var body: some View {
            let side = size * scale
            ZStack {
                Face(player: back, size: size * 0.6, marked: false).frame(width: side, height: side, alignment: .topLeading)
                Face(player: front, size: size * 0.7, marked: false).background { Circle().fill(Ink.panel).padding(-2) }.frame(width: side, height: side, alignment: .bottomTrailing)
            }
        }
    }
}

struct Crest: View {
    let team: TeamRef
    var size: CGFloat = 36

    var body: some View { CrestPicture(team.picture, name: team.name, id: team.id.rawValue, size: size) }
}

/// A player with a line under his name and a figure at the end, opening his tray unless told another.
struct PlayerLine<Figures: View>: View {
    private let player: PlayerRef
    private let detail: String?
    private let note: String?
    private let route: Route
    private let said: [String?]
    private let figures: Figures

    /// `said` is what comes after his name. `note` is a sentence, under the rest.
    init(_ player: PlayerRef, detail: String?, note: String? = nil, opens route: Route? = nil, said: [String?], @ViewBuilder figures: () -> Figures) {
        self.player = player
        self.detail = detail
        self.note = note
        self.route = route ?? .player(player.id)
        self.said = said
        self.figures = figures()
    }

    var body: some View {
        Opens(route, said: Spoken.sentence([player.spoken] + said)) {
            ListRow(player.full, detail: detail, note: note) { Face(player: player) } figures: { figures }
        }
    }
}

/// A player as small as he goes, where two sides share a row: his picture at the outer edge, and beside it his name over his
/// points, as in a matchup's lineups. His name shrinks a little before it is cut.
struct Spot: View {
    let player: PlayerRef
    var score: Score?
    var trails = false
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        HStack(spacing: 8) {
            if !trails { face }
            VStack(alignment: trails ? .trailing : .leading, spacing: 3) {
                Text(player.brief)
                    .textRole(.detail).lineLimit(size.isAccessibilitySize ? 2 : 1).minimumScaleFactor(0.8)
                    .multilineTextAlignment(trails ? .trailing : .leading)
                if let score { ScoreText(score, role: .smallFigure, dotted: false).fixedSize() }
            }
            if trails { face }
        }
        .frame(maxWidth: .infinity, minHeight: score == nil ? 40 : 48, alignment: trails ? .trailing : .leading)
    }

    private var face: some View { Face(player: player, size: score == nil ? 28 : 36, marked: false) }
}

/// A team in a list: its place, its name with a line under it, and a figure, opening its tray. Yours is filled.
struct TeamLine<Trailing: View>: View {
    var place: Int?
    let team: TeamRef
    var detail: String?
    var said: [String?] = []
    @ViewBuilder let figures: Trailing

    var body: some View {
        Opens(.team(team.id), said: Spoken.sentence([place.map(Figures.place), team.name, team.mine ? "your team" : nil, detail] + said)) {
            ListRow(team.name, place: place, detail: detail, mine: team.mine) { Crest(team: team) } figures: { figures }
        }
    }
}

/// Whom a team plays next, each with how likely it is to win.
struct NextMatchups: View {
    let games: [NextGame]

    var body: some View {
        if !games.isEmpty {
            Panel(games.count == 1 ? "Next Matchup" : "Next Matchups") {
                if games.contains(where: { !$0.win.isNone }) { Text("win odds") }
            } content: {
                Lines(games) { MatchupLine(week: $0.week, opponent: $0.opponent, win: $0.win) }
            }
        }
    }
}

/// A week still to play: against whom, and how likely a win is.
struct MatchupLine: View {
    let week: Int
    let opponent: TeamRef
    let win: Slices.Figure

    var body: some View {
        TeamLine(team: opponent, detail: "Week \(week)", said: win.isNone ? [] : ["win odds \(Spoken.figure(win.text))"]) { if !win.isNone { RowFigures(win.text) } }
    }
}

/// The first row of a card as long as its list: the names of its two columns.
struct FigureKey: View {
    private let rows: String
    private let figures: String

    init(_ rows: String, _ figures: String) { (self.rows, self.figures) = (rows, figures) }

    var body: some View {
        HStack(spacing: 12) {
            Text(rows)
            Spacer(minLength: 0)
            Text(figures).multilineTextAlignment(.trailing)
        }
        .detailed()
        .accessibilityHidden(true)
        .padding(.bottom, 4)
        .cardRow(first: true, last: false)
    }
}

/// Whoever won it all, on gold, with the games that did it.
struct ChampionCard: View {
    struct Round: Hashable {
        let name: String
        /// "+12.6", or "Bye".
        let result: String
        var opponent: TeamRef?

        static func == (a: Round, b: Round) -> Bool { a.name == b.name && a.result == b.result }
        func hash(into hasher: inout Hasher) { hasher.combine(name) }
    }
    /// The game that took it: what each scored, and whose picture stands beside the other score.
    struct Final {
        let score: FinalScore
        let loser: CrestPicture
    }

    let team: TeamRef
    var title = "Champion"
    /// "Beat Mono Labels in the final".
    var line: String?
    var final: Final?
    /// The rounds before the final.
    var rounds: [Round] = []
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        Opens(.team(team.id), said: Spoken.sentence([title, team.name, line, final?.score.spoken] + rounds.map { "\($0.name), \(Spoken.figure($0.result))" }), press: .tile) {
            VStack(alignment: .leading, spacing: 22) {
                Beside(alignment: .top, spacing: 14) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(title).textRole(.label)
                        Text(team.name).textRole(.hero).lineLimit(size.isAccessibilitySize ? nil : 3).minimumScaleFactor(0.7)
                        if let line { Text(line).textRole(.body) }
                    }
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    Crest(team: team, size: 92)
                        .overlay(alignment: .bottomTrailing) {
                            IconImage(.trophy, size: 24).centered()
                                .foregroundStyle(Ink.gold)
                                .frame(width: 42, height: 42)
                                .background(Ink.onGold, in: .circle)
                                .offset(x: 6, y: 10)
                                .dynamicTypeSize(...DynamicTypeSize.large)
                        }
                        .padding(.trailing, 6)
                }
                if !rounds.isEmpty || final != nil {
                    VStack(spacing: Card.seam) {
                        if !rounds.isEmpty { run }
                        if let final { scores(final) }
                    }
                }
            }
            .multilineTextAlignment(.leading)
            .foregroundStyle(Ink.onGold)
            .padding(Card.inset)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Ink.gold, in: .rect(cornerRadius: Card.radius, style: .continuous))
        }
        .onPage()
    }

    /// Two sides, as in any game: whoever won first and in full, the other lighter.
    private func scores(_ final: Final) -> some View {
        Beside(spacing: Card.seam) {
            let trails = !size.isAccessibilitySize
            tile(0, of: 2) {
                HStack(spacing: 10) {
                    Crest(team: team, size: 32)
                    Text(final.score.won).textRole(.large)
                }
            }
            tile(1, of: 2) {
                HStack(spacing: 10) {
                    if !trails { final.loser }
                    Text(final.score.lost).textRole(.large, quiet: true)
                    if trails { final.loser }
                }
            }
        }
    }

    private var run: some View {
        Beside(spacing: Card.seam) {
            ForEach(Array(rounds.enumerated()), id: \.offset) { index, round in
                let edge = Joined.edge(index, of: rounds.count, stacked: size.isAccessibilitySize)
                tile(index, of: rounds.count) {
                    VStack(alignment: edge, spacing: 2) {
                        Text(round.name).textRole(.detail)
                        HStack(spacing: 6) {
                            if edge != .trailing, let opponent = round.opponent { Crest(team: opponent, size: 20) }
                            Text(round.result).textRole(.smallFigure)
                            if edge == .trailing, let opponent = round.opponent { Crest(team: opponent, size: 20) }
                        }
                        .frame(minHeight: 22)
                    }
                }
            }
        }
    }

    private func tile(_ index: Int, of count: Int, @ViewBuilder content: () -> some View) -> some View {
        let stacked = size.isAccessibilitySize
        return content()
            .lineLimit(1)
            .minimumScaleFactor(0.8)
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, alignment: Alignment(horizontal: Joined.edge(index, of: count, stacked: stacked), vertical: .center))
            .background { Joined.shape(first: index == 0, last: index == count - 1, stacked: stacked, outer: 16, inner: 5).fill(.white.opacity(0.35)) }
    }
}
