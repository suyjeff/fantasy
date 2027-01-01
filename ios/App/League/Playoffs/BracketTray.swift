import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// The bracket as a page of League: the playoffs' own, and before they start the one the standings would make.
struct BracketPart: View {
    let league: League

    var body: some View {
        Asked(league, about: .part(.playoffs)) {
            try await league.ask(.bracket)
        } content: { slice in
            PartPage(league: league) {
                if slice.winners == nil, slice.losers == nil {
                    EmptyState("No Bracket Yet", icon: .bracket, detail: "It shows here once there are standings to make it from.").padding(.top, 60)
                } else {
                    BracketPage(slice: slice)
                }
            }
        }
    }
}

struct BracketTray: View {
    let league: League

    var body: some View {
        Asked(league, about: .bracket) {
            let slice = try await league.ask(.bracket)
            return slice.winners == nil && slice.losers == nil ? nil : slice
        } content: { (slice: BracketSlice) in
            TrayPage("Bracket", shows: .bracket) { BracketPage(slice: slice) }
        }
    }
}

private struct BracketPage: View {
    let slice: BracketSlice
    @State private var bowl = false

    var body: some View {
        if let draw = bowl ? slice.losers ?? slice.winners : slice.winners ?? slice.losers {
            let title = slice.winners != nil && !bowl
            if slice.winners != nil && slice.losers != nil || draw.who != nil {
                PageHead {
                    if let winners = slice.winners, let losers = slice.losers {
                        OptionMenu("Bracket", selection: $bowl, options: [.init(false, winners.name), .init(true, losers.name)])
                    }
                    if let who = draw.who { Text(who).detailed().multilineTextAlignment(.center).frame(maxWidth: .infinity) }
                }
            }
            if let champion = draw.champion {
                if title {
                    let run = BracketWords.run(draw), beaten = run.last?.opponent
                    let final = beaten.flatMap { team in
                        BracketWords.finalScore(draw).map { ChampionCard.Final(score: $0, loser: CrestPicture(team.picture, name: team.name, id: team.id.rawValue, size: 32)) }
                    }
                    ChampionCard(
                        team: champion, line: beaten.map { "Beat \($0.name) in the final" }, final: final,
                        rounds: (final == nil ? run : run.dropLast()).map { .init(name: $0.name, result: $0.result, opponent: $0.opponent) })
                } else {
                    Panel(draw.name) { TeamLine(team: champion, detail: "Winner") {} }
                }
            }
            BracketTree(rounds: draw.rounds)
            let placement = BracketWords.placement(draw)
            if !placement.isEmpty {
                GroupTitle("Placement Games")
                ForEach(placement) { game in
                    Level(game.label)
                    ResultPair(game: game)
                }
            }
            if title {
                ForEach(Array(draw.rounds.enumerated()), id: \.offset) { index, round in
                    if BracketWords.isOver(round) { Onward("\(round.name) Recap", to: .recap(index)) }
                }
            }
        }
        if !slice.places.isEmpty {
            Panel("Final Standings") {
                Lines(slice.places) { place in TeamLine(team: place.team, said: [place.place]) { RowFigures(place.place) } }
            }
        }
    }
}

/// A round's name, or what a game is, over what it names.
struct Level: View {
    private let text: String

    init(_ text: String) { self.text = text }

    var body: some View {
        Text(text).textRole(.label).foregroundStyle(Ink.detail).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, minHeight: 26)
            .padding(.horizontal, Card.margin)
            .accessibilityAddTraits(.isHeader)
    }
}

/// A game's two teams and what each scored, or its odds.
struct ResultPair: View {
    let game: BracketGame

    var body: some View {
        ScorePair(side(game.a), side(game.b), small: true).said(BracketWords.spoken(game)).onPage()
    }

    private func side(_ side: BracketSide) -> ScoreSide {
        let played = game.state == .live || game.state == .final
        return ScoreSide(
            id: side.team?.id.rawValue ?? "", name: side.team?.name ?? BracketWords.open(side), picture: side.team?.picture, mine: side.team?.mine == true,
            score: BracketWords.figure(side, in: game) ?? "–", kind: played ? game.state == .live ? .live : .final : .projected,
            won: game.winner != nil && game.winner == side.team?.id)
    }
}

/// The rounds one under another, a column for each half of the draw, joined by lines to the final. Your way through is in
/// your colour. At the accessibility sizes it is one column, and its rounds' names do the joining.
private struct BracketTree: View {
    let rounds: [BracketDraw.Round]
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        VStack(spacing: 0) {
            ForEach(Array(rounds.enumerated()), id: \.offset) { index, round in
                let (before, columns) = (index > 0 ? rounds[index - 1] : nil, BracketWords.columns(round))
                if index > 0, !size.isAccessibilitySize, let before {
                    Joins(from: BracketWords.columns(before).count, to: columns.count, mine: BracketWords.mine(before))
                }
                Level(BracketWords.heading(round)).padding(.horizontal, -Card.margin)
                if columns.count == 1, index == rounds.count - 1, let final = columns[0].first {
                    FinalPair(game: final, before: rounds.dropLast())
                } else {
                    let layout = size.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 8)) : AnyLayout(HStackLayout(alignment: .top, spacing: 8))
                    layout {
                        ForEach(Array(columns.enumerated()), id: \.offset) { _, games in
                            VStack(spacing: 8) {
                                ForEach(games) { BracketCard(game: $0, before: before) }
                            }
                            .frame(maxWidth: .infinity)
                        }
                    }
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.bottom, size.isAccessibilitySize ? 12 : 0)
                }
            }
        }
        .padding(.bottom, 4)
        .onPage()
    }
}

/// One game of it: its two sides, one over the other.
private struct BracketCard: View {
    let game: BracketGame
    let before: BracketDraw.Round?

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            BracketRow(side: game.a, game: game, before: before)
            BracketRow(side: game.b, game: game, before: before)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        // As tall as the one beside it, so that the lines under both touch them.
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .ground(.panel, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
    }
}

/// A side of a game: a team with its odds or its score, or the two that play for the place.
private struct BracketRow: View {
    let side: BracketSide
    let game: BracketGame
    let before: BracketDraw.Round?
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        let figure = BracketWords.figure(side, in: game, after: before)
        if let team = side.team {
            let won = game.winner == team.id
            Opens(
                .team(team.id),
                said: Spoken.sentence([side.seed.map { "\(Figures.place($0)) seed" }, team.name, team.mine ? "your team" : nil, figure.map(Spoken.figure), game.state == .live ? "live" : nil, won ? "won" : game.winner == nil ? nil : "lost"])
            ) {
                HStack(spacing: 10) {
                    Crest(team: team, size: 32)
                    // Its name has the width of the card, and the figure a line of its own.
                    VStack(alignment: .leading, spacing: 1) {
                        Text(team.name).textRole(won || team.mine ? .label : .detail).nameLines(team.name, size.isAccessibilitySize ? 4 : 2).minimumScaleFactor(0.85)
                        if let figure {
                            HStack(spacing: 4) {
                                if game.state == .live { LiveDot() }
                                Text(figure).textRole(figure == "Bye" ? .detail : .smallFigure, quiet: !won).foregroundStyle(figure == "Bye" || game.state == .upcoming ? Ink.detail : .words)
                            }
                            .fixedSize()
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .multilineTextAlignment(.leading)
                .padding(.vertical, 4)
                .opacity(game.winner != nil && !won ? 0.6 : 1)
            }
        } else {
            let feeders = BracketWords.feeders(side, before)
            HStack(spacing: 10) {
                if !feeders.isEmpty { Feeders(teams: feeders) }
                Text(BracketWords.open(side)).detailed()
            }
            .frame(minHeight: 44)
            .said(BracketWords.spoken(side, before))
        }
    }
}

/// Those who play for a place. Side by side, because letters over letters can't be read.
private struct Feeders: View {
    let teams: [TeamRef]

    var body: some View { HStack(spacing: 3) { ForEach(teams) { Crest(team: $0, size: 22) } } }
}

/// The game for the title, its sides facing.
private struct FinalPair: View {
    let game: BracketGame
    let before: ArraySlice<BracketDraw.Round>

    var body: some View {
        Pair(.small, mine: game.a.team?.mine == true ? .first : game.b.team?.mine == true ? .second : nil, mark: .gold(.trophy)) { place in
            FinalHalf(side: place == .first ? game.a : game.b, game: game, before: before)
        }
    }
}

private struct FinalHalf: View {
    let side: BracketSide
    let game: BracketGame
    let before: ArraySlice<BracketDraw.Round>
    @Environment(\.trails) private var trails

    var body: some View {
        let edge: HorizontalAlignment = trails ? .trailing : .leading
        if let team = side.team {
            let (figure, won) = (BracketWords.figure(side, in: game), game.winner == team.id)
            Opens(.team(team.id), said: Spoken.sentence([team.name, figure.map(Spoken.figure), won ? "champion" : nil]), press: .tile) {
                VStack(alignment: edge, spacing: 4) {
                    Outward(spacing: 7) {
                        Crest(team: team, size: 26)
                        Text(team.name).textRole(.label).lineLimit(2).minimumScaleFactor(0.8)
                    }
                    if let figure { Text(figure).textRole(.large, quiet: game.state == .upcoming).foregroundStyle(game.state == .upcoming ? Ink.detail : .words).lineLimit(1) }
                }
                .frame(maxWidth: .infinity, alignment: trails ? .trailing : .leading)
            }
        } else {
            let reach = BracketWords.reach(side, before)
            VStack(alignment: edge, spacing: 5) {
                if !reach.isEmpty { Feeders(teams: reach) }
                if reach.isEmpty { Text(BracketWords.open(side)).detailed() }
            }
            .frame(minHeight: 34)
            .said(reach.isEmpty ? BracketWords.open(side) : "One of \(TradeWords.list(reach.map(\.name)))")
        }
    }
}

/// From one round to the next: straight down each column, or both columns into one.
private struct Joins: View {
    let from: Int
    let to: Int
    /// The column that is your way through.
    let mine: Int?

    var body: some View {
        // Straight down, it goes on past the round's name, which stands between two of them.
        let past: CGFloat = from == to && from > 1 ? 26 : 0
        ZStack {
            // Yours goes over the other where they meet.
            ForEach((0..<from).sorted { a, _ in a != mine }, id: \.self) { column in
                Line(start: CGFloat(column * 2 + 1) / CGFloat(from * 2), end: from == to ? CGFloat(column * 2 + 1) / CGFloat(to * 2) : 0.5)
                    .stroke(column == mine ? AnyShapeStyle(Ink.accent) : AnyShapeStyle(Ink.words.opacity(0.22)), style: StrokeStyle(lineWidth: 2.5))
            }
        }
        .frame(height: 22 + past)
        .padding(.bottom, -past)
        .accessibilityHidden(true)
    }

    /// Down, across and down again, round where it turns.
    private struct Line: Shape {
        let start: CGFloat
        let end: CGFloat

        func path(in rect: CGRect) -> Path {
            let (a, b, turn) = (rect.minX + rect.width * start, rect.minX + rect.width * end, min(7, rect.height / 2))
            return Path { path in
                path.move(to: CGPoint(x: a, y: rect.minY))
                if abs(a - b) > turn * 2 {
                    let way: CGFloat = b > a ? 1 : -1
                    path.addLine(to: CGPoint(x: a, y: rect.midY - turn))
                    path.addQuadCurve(to: CGPoint(x: a + turn * way, y: rect.midY), control: CGPoint(x: a, y: rect.midY))
                    path.addLine(to: CGPoint(x: b - turn * way, y: rect.midY))
                    path.addQuadCurve(to: CGPoint(x: b, y: rect.midY + turn), control: CGPoint(x: b, y: rect.midY))
                }
                path.addLine(to: CGPoint(x: b, y: rect.maxY))
            }
        }
    }
}
