import Design
import Screens
import Slices
import SwiftUI

/// What sets a team's place apart: first on gold, yours filled, and last in red.
enum RankLook {
    case plain, first, mine, last

    init(_ team: RevealTeam, last: Bool) { self = team.rank == 1 ? .first : team.team.mine ? .mine : last ? .last : .plain }

    /// What is less than the name, and the place itself.
    var quiet: Ink { self == .first ? .onGold : .detail }
    var place: Ink { self == .first ? .onGold : self == .last ? .down : self == .mine ? .words : .detail }
}

private struct RankGround: ViewModifier {
    let look: RankLook
    /// What a plain one stands on, if that isn't there already.
    let plain: Bool
    let radius: CGFloat

    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
        switch look {
        case .first: content.foregroundStyle(Ink.onGold).background(Ink.gold, in: shape)
        case .mine: content.ground(.hero, in: shape)
        case .plain, .last: if plain { content.ground(.panel, in: shape) } else { content }
        }
    }
}

/// Over the ranking, whoever has just come in, large. Before last place and before first it is the place itself, waiting for
/// somebody. When it is over, the first one stays there.
struct Presenter: View {
    let team: RevealTeam?
    /// How many teams there are, and how many are in.
    let count: Int
    let landed: Int

    static let height: CGFloat = 104
    @Environment(\.dynamicTypeSize) private var size
    private var place: Int { team?.rank ?? max(1, count - landed) }

    var body: some View {
        let look = team.map { RankLook($0, last: RevealStage.isLast($0.rank, of: count)) } ?? .plain
        let layout = size.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(spacing: 12))
        layout {
            HStack(spacing: 12) {
                Text("\(place)").textRole(.score).foregroundStyle(look == .plain ? .words : look.place).contentTransition(.numericText(countsDown: true)).lineLimit(1).fixedSize().frame(minWidth: 44)
                if let team {
                    Crest(team: team.team, size: 48)
                        .overlay(alignment: .bottomTrailing) {
                            if look == .first { IconImage(.league, size: 15).foregroundStyle(Ink.gold).frame(width: 26, height: 26).background(Ink.onGold, in: .circle).offset(x: 7, y: 7) }
                        }
                        .id(team.team.id)
                        .transition(.scale(scale: 0.8).combined(with: .opacity))
                }
            }
            VStack(alignment: .leading, spacing: 2) {
                Text(team?.team.name ?? (place == 1 ? "First Place" : "Last Place")).textRole(.banner).lineLimit(team.map { $0.team.name.count > 18 || size.isAccessibilitySize } == true ? 2 : 1).minimumScaleFactor(0.6)
                if let team { Text(RevealWords.line(team)).textRole(.detail).foregroundStyle(look.quiet).lineLimit(size.isAccessibilitySize ? 2 : 1).minimumScaleFactor(0.8) }
            }
            .foregroundStyle(team == nil ? Ink.detail : look == .first ? .onGold : .words)
            .frame(maxWidth: .infinity, alignment: .leading)
            // One name takes the other's place at once: fading, both would be there.
            .id(team?.team.id)
            .transition(.identity)
            if let team {
                VStack(alignment: .trailing, spacing: 0) {
                    Text(team.score.text).textRole(.lead)
                    if let move = RevealWords.move(team) { Text(move).textRole(.detailFigure).foregroundStyle(look == .first ? Ink.onGold : team.move > 0 ? .up : .down) }
                }
                .lineLimit(1)
                .fixedSize()
            }
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 10)
        .frame(minHeight: Self.height)
        .modifier(RankGround(look: look, plain: true, radius: 28))
        .grows()
        .motion(.settle, value: landed)
        .motion(.settle, value: team?.team.id)
        // First place has no row under it. Whoever else is here has.
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(team.map(RankRow.said) ?? "")
        .accessibilityIdentifier("rank \(place)")
        .accessibilityHidden(look != .first)
    }
}

/// A team in its place, with its record and its game, how far it moved, and its score. At the accessibility sizes the
/// figures go under its name.
struct RankRow: View {
    let team: RevealTeam
    var height: CGFloat = 48
    var last = false
    @ScaledMetric(relativeTo: .body) private var places = 26.0
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        let look = RankLook(team, last: last)
        HStack(spacing: 10) {
            Text("\(team.rank)").textRole(.figure).foregroundStyle(look.place).lineLimit(1).fixedSize().frame(minWidth: places)
            if !size.isAccessibilitySize { Crest(team: team.team, size: min(32, height - 8)) }
            if size.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 4) {
                    Text(team.team.name).textRole(.name)
                    Text(RevealWords.line(team)).textRole(.detail).foregroundStyle(look.quiet)
                    HStack(spacing: 10) { score; move(look) }
                }
                .padding(.vertical, 8)
                Spacer(minLength: 0)
            } else {
                name(look).frame(maxWidth: .infinity, alignment: .leading)
                move(look)
                score.frame(minWidth: 26, alignment: .trailing)
            }
        }
        .padding(.horizontal, 12)
        .frame(minHeight: height)
        .modifier(RankGround(look: look, plain: false, radius: min(20, height / 2)))
        .padding(.horizontal, 8)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Self.said(team))
        .accessibilityIdentifier("rank \(team.rank)")
    }

    static func said(_ team: RevealTeam) -> String {
        Spoken.sentence([
            Figures.place(team.rank), team.team.name, team.team.mine ? "your team" : nil, RevealWords.from(team).lowercased(), "score \(team.score.text)", RevealWords.line(team),
        ])
    }

    private var score: some View { Text(team.score.text).textRole(.figure).lineLimit(1) }

    @ViewBuilder private func move(_ look: RankLook) -> some View {
        if let move = RevealWords.move(team) {
            Text(move).textRole(.detailFigure).foregroundStyle(look == .first ? Ink.onGold : team.move > 0 ? .up : .down).lineLimit(1).fixedSize()
        }
    }

    /// The line under it goes before any of the name does.
    private func name(_ look: RankLook) -> some View {
        ViewThatFits(in: .horizontal) {
            if height >= 42 {
                named(look, over: RevealWords.line(team))
                named(look, over: team.record)
            }
            Text(team.team.name).textRole(.name).fixedSize()
            Text(team.team.name).textRole(height >= 42 ? .compact : .name).lineLimit(height >= 42 ? 2 : 1).minimumScaleFactor(0.7)
        }
    }
    private func named(_ look: RankLook, over line: String) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(team.team.name).textRole(.name)
            Text(line).textRole(.detail).foregroundStyle(look.quiet)
        }
        .lineLimit(1)
        .fixedSize()
    }
}

/// A place nobody has come into yet.
struct EmptyRank: View {
    let place: Int
    @ScaledMetric(relativeTo: .body) private var places = 26.0

    var body: some View {
        HStack(spacing: 10) {
            Text("\(place)").textRole(.figure).foregroundStyle(Ink.detail).lineLimit(1).fixedSize().frame(minWidth: places)
            Capsule().fill(Ink.words.opacity(0.1)).frame(width: 96, height: 8)
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 20)
        .accessibilityHidden(true)
    }
}
