import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// The rest of the season played out once, of the thousands the odds are counted from, under whatever is picked, and another
/// as often as you like.
struct SeasonTray: View {
    let league: League
    @Environment(AppModel.self) private var app
    @State private var seed = Int.random(in: 0..<1_000_000_000)
    @State private var tally = SeasonWords.Tally()
    /// The last one counted: asking again for the same season doesn't count it twice.
    @State private var counted: Int?

    var body: some View {
        Asked(league, about: .season, again: seed) {
            let slice = try await league.ask(.playSeason, PlaySeasonArg(seed: seed, under: app.whatIf))
            if let slice, counted != seed {
                counted = seed
                tally.add(slice)
            }
            return slice
        } content: { (slice: PlayedSeasonSlice) in
            TrayPage("Simulated Season", shows: .season) { SeasonPage(slice: slice, tally: tally) }
                .safeAreaBar(edge: .bottom, spacing: 0) {
                    Button("Play Again") { seed = Int.random(in: 0..<1_000_000_000) }.contentAction(main: true, wide: true).accessibilityIdentifier("again").onPage()
                }
        }
        .feels(.tap, counted)
    }
}

private struct SeasonPage: View {
    let slice: PlayedSeasonSlice
    let tally: SeasonWords.Tally

    var body: some View {
        if let final = SeasonWords.final(slice) {
            FinalCard(final: final)
        } else if let champion = slice.champion {
            ChampionCard(team: champion, title: "Simulated Champion")
        }
        if let mine = slice.mine {
            Panel {
                VStack(alignment: .leading, spacing: 16) {
                    HStack(spacing: 12) {
                        if let team = slice.standings.first(where: { $0.team.mine })?.team { Crest(team: team, size: 44) }
                        VStack(alignment: .leading, spacing: 2) {
                            Beside(spacing: 8) {
                                Text("Your Season").textRole(.title).accessibilityAddTraits(.isHeader).frame(maxWidth: .infinity, alignment: .leading)
                                Pill(mine.in ? "Made Playoffs" : "Missed Playoffs", tone: mine.in ? .pos : .neg, icon: mine.in ? .helps : .hurts)
                            }
                            if let yours = slice.stories.first(where: { $0.kind == .you }), !yours.parts.isEmpty { Text(WeekWords.text(yours.parts)).detailed() }
                        }
                        .fixedSize(horizontal: false, vertical: true)
                    }
                    StatCells([StatItem("Record", mine.record), StatItem("Seed", Figures.place(mine.seed))])
                }
            }
        }
        // One season is chance. Several start to say something.
        if let spoken = tally.spoken {
            Panel("After \(tally.seasons) Simulations") {
                StatCells([StatItem("Made playoffs", "\(tally.made) of \(tally.seasons)"), StatItem("Won the title", "\(tally.titles) of \(tally.seasons)")])
            }
            .said(spoken)
            .accessibilityIdentifier("tally")
        }
        let moments = SeasonWords.moments(slice)
        if !moments.isEmpty {
            Panel("Key Moments") {
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(Array(moments.enumerated()), id: \.offset) { index, moment in MomentLine(moment: moment, last: index == moments.count - 1) }
                }
                .padding(.top, 6)
            }
        }
        Panel("Final Standings") {
            Text("Record")
        } content: {
            VStack(spacing: 0) {
                ForEach(Array(slice.standings.enumerated()), id: \.element.team.id) { index, row in
                    TeamLine(place: row.seed, team: row.team, said: [row.record, row.in ? "in the playoffs" : "missed the playoffs"]) { RowFigures(row.record) }
                    if row.in, slice.standings.indices.contains(index + 1), !slice.standings[index + 1].in { Cutoff("Playoff cutoff") }
                }
            }
        }
    }
}

/// The game for the title, on gold: the two who played it leaning into each other, whoever won edged in white as a sticker is,
/// and under them how it went, with the cup beside the score that took it.
private struct FinalCard: View {
    let final: SeasonWords.Game
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        let stacked = size.isAccessibilitySize
        VStack(spacing: 16) {
            Text("Championship").textRole(.title).accessibilityAddTraits(.isHeader)
            HStack(spacing: 2) {
                crest(final.winner, leaning: -9, won: true).zIndex(1)
                crest(final.loser, leaning: 9, won: false)
            }
            .overlay {
                // Where the two meet.
                Text("vs").lettering(14).foregroundStyle(Ink.gold)
                    .frame(width: 38, height: 38)
                    .background(Ink.onGold, in: .circle)
                    .background { Circle().fill(Ink.gold).padding(-4) }
                    .offset(x: 2, y: 26)
            }
            // The white is on one side only, and the two are in the middle with it.
            .offset(x: Self.edge / 2)
            .padding(.vertical, 8 + Self.edge)
            .dynamicTypeSize(.large)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(final.winner.name) beat \(final.loser.name)")
            let layout = stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 16)) : AnyLayout(HStackLayout(alignment: .top, spacing: 16))
            layout {
                side(final.winner, final.scores.winner, won: true, trails: false)
                side(final.loser, final.scores.loser, won: false, trails: !stacked)
            }
        }
        .foregroundStyle(Ink.onGold)
        .padding(Card.inset)
        .frame(maxWidth: .infinity)
        .background(Ink.gold, in: .rect(cornerRadius: Card.radius, style: .continuous))
        .onPage()
    }

    private static let edge: CGFloat = 9

    /// Both are one size. Outside the white the card shows, so that the one in front stands clear of the other.
    private func crest(_ team: TeamRef, leaning: Double, won: Bool) -> some View {
        let size: CGFloat = 108, edge = Self.edge
        return Crest(team: team, size: size)
            .background {
                if won {
                    // Drawn along the picture's own outline, so that it is as wide around the corners as along the sides.
                    CrestPicture.shape(size).stroke(Ink.gold, lineWidth: (edge + 4) * 2)
                    CrestPicture.shape(size).stroke(.white, lineWidth: edge * 2)
                }
            }
            .rotationEffect(.degrees(leaning))
    }

    private func side(_ team: TeamRef, _ score: String, won: Bool, trails: Bool) -> some View {
        Opens(.team(team.id), said: Spoken.sentence([team.name, won ? "champion" : "runner-up", "\(Spoken.figure(score)) points"]), press: .tile) {
            VStack(alignment: trails ? .trailing : .leading, spacing: 2) {
                Text(team.name).textRole(won ? .title : .body).nameLines(team.name, size.isAccessibilitySize ? 4 : 2).minimumScaleFactor(0.8)
                HStack(spacing: 8) {
                    Text(score).textRole(.hero, quiet: !won).lineLimit(1).minimumScaleFactor(0.7)
                    if won { IconImage(.trophy, size: 26) }
                }
            }
            .multilineTextAlignment(trails ? .trailing : .leading)
            .frame(maxWidth: .infinity, alignment: trails ? .topTrailing : .topLeading)
        }
    }
}

/// Something that happened on the way, on a line down the season: when, what kind of thing it was, and the game or how it went.
private struct MomentLine: View {
    let moment: SeasonWords.Moment
    let last: Bool
    @ScaledMetric(relativeTo: .footnote) private var line = 28.0

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Beside(spacing: 12) {
                Text(moment.when).textRole(.label).frame(maxWidth: .infinity, alignment: .leading)
                Pill(moment.kind, tone: tone)
            }
            .frame(minHeight: line)
            if let game = moment.game {
                FinishedSide(crest: Crest(team: game.winner, size: 24), name: game.winner.name, score: game.scores.winner, won: true)
                FinishedSide(crest: Crest(team: game.loser, size: 24), name: game.loser.name, score: game.scores.loser, won: false)
            } else {
                HStack(alignment: .top, spacing: 10) {
                    Crest(team: moment.story.a, size: 24)
                    Text(WeekWords.text(moment.story.parts)).textRole(.body).fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .padding(.bottom, last ? 0 : 22)
        .padding(.leading, 26)
        .background(alignment: .topLeading) {
            VStack(spacing: 6) {
                Circle().fill(Ink.words).frame(width: 10, height: 10)
                if !last { Capsule().fill(Ink.words.opacity(0.14)).frame(width: 2) }
            }
            .frame(width: 10)
            .padding(.top, line / 2 - 5)
            .padding(.bottom, last ? 0 : -(line / 2 - 11))
        }
        .said(moment.spoken)
    }

    private var tone: Tone {
        switch moment.story.kind {
        case .streak: .pos
        case .slump: .neg
        default: .neutral
        }
    }
}

/// One team of a game that is over, on a line of its own under or over the other's.
struct FinishedSide<Art: View>: View {
    let crest: Art
    let name: String
    let score: String?
    let won: Bool

    var body: some View {
        HStack(spacing: 10) {
            crest
            Text(name).textRole(won ? .title : .body).lineLimit(2).frame(maxWidth: .infinity, alignment: .leading)
            if let score { Text(score).textRole(.figure, quiet: !won).fixedSize() }
        }
        .foregroundStyle(won ? Ink.words : .detail)
        .frame(minHeight: 30)
    }
}
