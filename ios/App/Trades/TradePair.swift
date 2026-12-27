import Design
import Screens
import Slices
import SwiftUI

/// A trade as its two halves, whom you send and whom you get. Someone alone on his side is large, in the middle of it.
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
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        Pair(.inset, mark: .swap) { place in
            HalfView(half: place == .first ? first : second, opens: opens)
                // Clear of the mark.
                .padding(place == .first ? .trailing : .leading, size.isAccessibilitySize ? 0 : 4)
        }
    }
}

private struct HalfView: View {
    let half: TradePair.Half
    let opens: Bool
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        Text(half.title).textRole(.detail, weight: .semibold).lineLimit(2).padding(.bottom, 2)
        if half.players.count == 1, half.money == nil, !size.isAccessibilitySize {
            opening(half.players[0]) { alone(half.players[0]) }.frame(maxHeight: .infinity)
        } else {
            VStack(alignment: .leading, spacing: 0) {
                ForEach(half.players, id: \.player.id) { one in opening(one) { row(one) } }
                if let money = half.money { Text("\(money) FAAB").textRole(.compact).frame(minHeight: 36) }
                if half.players.isEmpty, half.money == nil { Text("Nothing").detailed().frame(minHeight: 44) }
            }
        }
    }

    @ViewBuilder private func opening(_ one: TradePair.Half.One, @ViewBuilder _ content: () -> some View) -> some View {
        if opens {
            Opens(.player(one.player.id), said: Spoken.sentence([one.player.spoken, one.figure.map { "\($0) points a week" }])) { content() }
        } else {
            content()
        }
    }

    private func row(_ one: TradePair.Half.One) -> some View {
        HStack(spacing: 8) {
            Face(player: one.player, size: 34)
            VStack(alignment: .leading, spacing: 0) {
                Text(one.player.unit ? TeamColor.name(one.player.nfl ?? one.player.short) : one.player.short)
                    .textRole(.compact).lineLimit(size.isAccessibilitySize ? nil : 1).minimumScaleFactor(0.65)
                line(one)
            }
        }
        .frame(minHeight: 44)
    }

    private func alone(_ one: TradePair.Half.One) -> some View {
        VStack(spacing: 0) {
            Face(player: one.player, size: 60).padding(.bottom, 4)
            Text(one.player.name).textRole(.compact).lineLimit(2).minimumScaleFactor(0.8)
            line(one)
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    /// "WR, 14.2".
    private func line(_ one: TradePair.Half.One) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            Text(one.figure == nil ? one.player.pos : "\(one.player.pos),").textRole(.detail)
            if let figure = one.figure { Text(figure).textRole(.detailFigure) }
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
                Comparison(rows.map { ComparisonRow($0.title, $0.figures, best: nil, isChange: true) }, names: slice.sides.map { $0.team.mine ? "For you" : "For \($0.team.name)" })
                ForEach(yours, id: \.label) { FigureRow($0.label, $0.value, unit: $0.unit, tone: .change($0.value)) }
            }
        }
    }

    private var yours: [StatItem] {
        var out: [StatItem] = []
        if let title = slice.leverage?.mineTitle, !title.isNone { out.append(StatItem("Your title odds", title.text)) }
        if let gain = slice.yours { out.append(StatItem("With your projections", gain.text, unit: "pts/wk")) }
        return out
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
            .textRole(.compact, weight: .semibold)
        } else {
            HStack(alignment: .top, spacing: Card.seam) {
                ForEach(slice.sides, id: \.team.id) { side in
                    VStack(spacing: 4) {
                        Crest(team: side.team, size: 28)
                        if !size.isAccessibilitySize { Text(name(side.team)).textRole(.unit).lineLimit(2).multilineTextAlignment(.center) }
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
            Panel(named ? "Odds \(side.team.name) Accepts" : "Odds They Accept") {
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
                    Text(TradeWords.names(players)).textRole(.compact).fixedSize(horizontal: false, vertical: true)
                }
                .said(TradeWords.names(players))
            }
        }
    }
}
