import Design
import Screens
import Slices
import SwiftUI

/// A trade as its two halves, whom you send and whom you get. The two mirror each other, and someone alone on his side is large.
struct TradePair: View {
    struct Half {
        struct One {
            let player: PlayerRef
            /// His points a week.
            let figure: String?
        }
        let title: String
        let players: [One]
        /// What goes with them: "$12".
        let money: String?

        init(_ title: String, _ players: [One], money: String? = nil) { (self.title, self.players, self.money) = (title, players, money) }
        init(_ title: String, _ players: [DealPlayer], money: String? = nil) {
            self.init(title, players.map { One(player: $0.player, figure: $0.perWeek.isNone ? nil : $0.perWeek.text) }, money: money)
        }
    }

    let first: Half
    let second: Half
    /// Whether each player opens his tray.
    var opens = false
    /// A card of its own on the page, where there is none to be in.
    var isOpen = false

    var body: some View {
        Pair(isOpen ? .open : .inset, mark: .swap) { HalfView(half: $0 == .first ? first : second, opens: opens) }
    }
}

private struct HalfView: View {
    let half: TradePair.Half
    let opens: Bool
    @Environment(\.trails) private var trails
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        Text(half.title).textRole(.label).lineLimit(2).padding(.bottom, 6)
        if half.players.count == 1, half.money == nil, !size.isAccessibilitySize {
            opening(half.players[0]) { alone(half.players[0]) }
        } else {
            VStack(alignment: column, spacing: 0) {
                ForEach(half.players, id: \.player.id) { one in opening(one) { row(one) } }
                if let money = half.money { Text("\(money) FAAB").textRole(.detail).frame(minHeight: 36) }
                if half.players.isEmpty, half.money == nil { Text("Nothing").detailed().frame(minHeight: 44) }
            }
        }
    }

    private var edge: Alignment { trails ? .trailing : .leading }
    private var column: HorizontalAlignment { trails ? .trailing : .leading }

    @ViewBuilder private func opening(_ one: TradePair.Half.One, @ViewBuilder _ content: () -> some View) -> some View {
        if opens {
            Opens(.player(one.player.id), said: Spoken.sentence([one.player.spoken, one.figure.map { "\($0) points a week" }])) { content() }
        } else {
            content()
        }
    }

    private func row(_ one: TradePair.Half.One) -> some View {
        Outward {
            Face(player: one.player, size: 34)
            VStack(alignment: column, spacing: 0) {
                Text(one.player.brief)
                    .textRole(.detail).lineLimit(size.isAccessibilitySize ? nil : 1).minimumScaleFactor(0.8)
                line(one)
            }
        }
        .frame(maxWidth: .infinity, minHeight: 44, alignment: edge)
    }

    private func alone(_ one: TradePair.Half.One) -> some View {
        VStack(alignment: column, spacing: 0) {
            Face(player: one.player, size: 60).padding(.bottom, 6)
            Text(one.player.full).textRole(.detail).lineLimit(2).minimumScaleFactor(0.8)
            line(one)
        }
        .multilineTextAlignment(trails ? .trailing : .leading)
        .frame(maxWidth: .infinity, alignment: edge)
    }

    /// "WR, 14.2".
    private func line(_ one: TradePair.Half.One) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            Text(one.figure == nil ? one.player.pos : "\(one.player.pos),").textRole(.detail)
            if let figure = one.figure { Text(figure).textRole(.smallFigure) }
        }
        .foregroundStyle(Ink.detail)
        .lineLimit(1)
        .minimumScaleFactor(0.8)
    }
}

/// What a trade does for each team in it, facing, and under it what is known only of you.
struct WhatChanges: View {
    let slice: DealSlice
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        let rows = TradeWords.changes(slice)
        if !rows.isEmpty {
            Panel("Trade Impact") {
                heads.padding(.top, 4).padding(.bottom, 6).accessibilityHidden(true)
                VStack(spacing: 5) {
                    Comparison(rows.map { ComparisonRow($0.title, $0.figures, best: $0.best, isChange: true) }, names: slice.sides.map { $0.team.mine ? "For you" : "For \($0.team.name)" })
                    // With more than two there is no telling whose the other odds are.
                    if slice.sides.count != 2, let title = slice.leverage?.mineTitle, !title.isNone { FactBar("Your title odds", icon: .trophy, title.text, tone: .change(title.text)) }
                    if let gain = slice.yours { FactBar("With your projections", gain.text, unit: "pts/wk", tone: .change(gain.text)) }
                }
            }
        }
    }

    /// Whose figures are under them: at the edges as two sides' are, or a column each.
    @ViewBuilder private var heads: some View {
        if slice.sides.count == 2, !size.isAccessibilitySize {
            HStack(spacing: 8) {
                Crest(team: slice.sides[0].team, size: 28)
                Text(name(slice.sides[0].team)).lineLimit(1).layoutPriority(1)
                Spacer(minLength: 12)
                Text(name(slice.sides[1].team)).lineLimit(1)
                Crest(team: slice.sides[1].team, size: 28)
            }
            .textRole(.label)
        } else {
            HStack(alignment: .top, spacing: Card.seam) {
                ForEach(slice.sides, id: \.team.id) { side in
                    VStack(spacing: 4) {
                        Crest(team: side.team, size: 28)
                        if !size.isAccessibilitySize { Text(name(side.team)).textRole(.detail).lineLimit(2).multilineTextAlignment(.center) }
                    }
                    .frame(maxWidth: .infinity)
                }
            }
        }
    }
    private func name(_ team: TeamRef) -> String { team.mine ? "You" : team.name }
}

/// How likely another team is to accept, and why. `named` where more than one has to.
struct TheirOdds: View {
    let side: DealSideRow
    var named = false

    var body: some View {
        if side.odds != nil || !side.reasons.isEmpty || !side.problems.isEmpty {
            Panel(named ? "Acceptance Odds: \(side.team.name)" : "Acceptance Odds") {
                if let odds = side.odds { Pill(odds) }
            } content: {
                Reasons(side.problems.map { Reason($0, .warn) } + side.reasons.map { Reason($0) })
            }
        }
    }
}

/// Who has to go to make room.
struct Drops: View {
    let title: String
    let players: [PlayerRef]

    var body: some View {
        if !players.isEmpty {
            Panel(title) {
                HStack(spacing: 12) {
                    Overlapped(Array(players.prefix(3))) { Face(player: $0, size: 30, marked: false) }
                    Text(TradeWords.names(players)).textRole(.body).fixedSize(horizontal: false, vertical: true)
                }
                .said(TradeWords.names(players))
            }
        }
    }
}
