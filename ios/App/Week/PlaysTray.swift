import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Every score and big play of the week by the starters in your matchup: on the field, and listed under it.
struct PlaysTray: View {
    let league: League
    @State private var shown = PlaysShown.both
    @State private var picked: String?

    var body: some View {
        // Read here, or a switch wouldn't draw the page again.
        let (shown, picked) = ($shown, $picked)
        Asked(league, about: .plays) {
            let slice = try await league.ask(.plays)
            return slice.mine == nil ? nil : slice
        } content: { slice in
            TrayPage(PlayWords.title, shows: .plays) { PlaysPage(slice: slice, shown: shown, picked: picked) }
        }
        .reads(league)
    }
}

private struct PlaysPage: View {
    let slice: PlaysSlice
    @Binding var shown: PlaysShown
    @Binding var picked: String?

    var body: some View {
        let plays = PlayWords.plays(slice, shown)
        Segments("Whose plays", selection: $shown, options: PlaysShown.allCases.map { (value: $0, title: $0.title) }).onPage()
        Panel { FieldAndPlay(slice: slice, shown: shown, picked: $picked) }
        list("Scores", PlayWords.scores(plays))
        list("Big Plays", PlayWords.big(plays))
    }

    @ViewBuilder private func list(_ title: String, _ plays: [ScoringPlay]) -> some View {
        if !plays.isEmpty {
            Panel(title) { Text("pts") } content: { Lines(plays) { PlayRow(play: $0, team: team($0)) } }
        }
    }
    private func team(_ play: ScoringPlay) -> TeamRef? { (play.side == .mine ? slice.mine : slice.theirs)?.team }
}

/// The same on Week, as the games are played: the scores and the last play on a plainer field, the one you pick under it, and the
/// way to all of them. It is there once there is a play to show.
struct PlaysPanel: View {
    let league: League
    @State private var slice: PlaysSlice?
    @State private var picked: String?
    @Environment(AppModel.self) private var app

    var body: some View {
        Group {
            if let slice, !slice.plays.isEmpty {
                Panel(PlayWords.title) {
                    Button { app.trail.open(.plays) } label: { Pill("See All", arrow: .forward) }
                        .buttonStyle(.plain)
                        .accessibilityLabel("See All \(slice.plays.count)")
                        .accessibilityIdentifier("open plays")
                } content: {
                    FieldAndPlay(slice: slice, isBrief: true, picked: $picked)
                }
            } else {
                // Somewhere for the reading to hang on until there is one.
                Color.clear.frame(height: 0).accessibilityHidden(true)
            }
        }
        .task(id: league.round) { if let new = try? await league.ask(.plays) { slice = new } }
        .reads(league)
    }
}

extension View {
    /// Reads the plays of the games your starters are in, and again with each live round: they come from ESPN, whatever became of the scores. Never on `round`, which this moves.
    fileprivate func reads(_ league: League) -> some View { task(id: league.rounds) { try? await league.readPlays() } }
}

/// The field with what is on it, and under it the play that is picked: the newest until you pick another.
private struct FieldAndPlay: View {
    let slice: PlaysSlice
    var shown = PlaysShown.both
    var isBrief = false
    @Binding var picked: String?

    var body: some View {
        let plays = isBrief ? PlayWords.brief(slice) : PlayWords.plays(slice, shown)
        if let play = plays.first(where: { $0.key == picked }) ?? plays.first {
            VStack(spacing: isBrief ? 6 : 12) {
                if !isBrief, let theirs = slice.theirs, let mine = slice.mine { FieldKey(theirs: theirs.team.name, mine: mine.team.name) }
                PlayField(plays.map(FieldMark.init), picked: Binding { play.key } set: { picked = $0 }, isPlain: isBrief, said: said)
                let row = PlayRow(play: play, team: (play.side == .mine ? slice.mine : slice.theirs)?.team)
                // A card's last row has its own room under it.
                if isBrief { row.padding(.bottom, -8) } else { row.padding(.horizontal, 12).ground(.box, in: RoundedRectangle(cornerRadius: 18, style: .continuous)) }
            }
        } else {
            EmptyState("No Plays Yet", icon: .clock, detail: PlayWords.none(slice, shown))
        }
    }

    private var said: String { ([slice.mine, slice.theirs].compactMap { $0 }.map(PlayWords.summary)).joined(separator: ". ") }
}

extension FieldMark {
    fileprivate init(_ play: ScoringPlay) {
        let (from, to) = (PlayWords.place(play.from, play.side), PlayWords.place(play.to, play.side))
        self.init(play.key, isMine: play.side == .mine, isScore: PlayWords.isScore(play.kind), icon: play.kind.icon, from: Place(from.x, from.y), to: Place(to.x, to.y))
    }
}

extension ScoringPlay.Kind {
    /// A ball lost is a warning, whoever took it.
    fileprivate var icon: Icon {
        switch self {
        case .td: .touchdown
        case .fg: .fieldGoal
        case .safety: .safety
        case .big: .bigPlay
        case .takeaway: .alert
        }
    }
}

/// Who made a play, what it was and what it was worth. His picture is ringed in his side's colour, with the kind of play on it.
private struct PlayRow: View {
    let play: ScoringPlay
    let team: TeamRef?

    var body: some View {
        if let him = play.who.first?.player {
            Opens(.player(him.id), said: Spoken.sentence([names, team.map { "for \($0.name)" }, PlayWords.detail(play), "\(Spoken.figure(play.points.text)) points"])) {
                ListRow(names, detail: PlayWords.detail(play)) {
                    Face(player: him, size: 36, marked: false)
                        .padding(4)
                        .overlay { Circle().strokeBorder(side.fill, lineWidth: 2) }
                        .overlay(alignment: .bottomTrailing) {
                            IconImage(play.kind.icon, size: 14).foregroundStyle(side.words)
                                .frame(width: 22, height: 22)
                                .background(side.fill, in: .circle)
                                .padding(2)
                                .background(Behind(), in: .circle)
                                .offset(x: 7, y: 4)
                                .dynamicTypeSize(.large)
                        }
                } figures: {
                    RowFigures(play.points.text)
                }
            }
        }
    }

    private var side: (fill: Ink, words: Ink) { play.side == .mine ? (.hero, .onHero) : (.rival, .onRival) }

    /// "Goff and Williams", where one side has both ends of a pass.
    private var names: String { play.who.count == 1 ? play.who[0].player.full : play.who.map(\.player.brief).joined(separator: " and ") }
}
