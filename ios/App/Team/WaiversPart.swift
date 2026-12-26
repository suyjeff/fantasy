import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Who to pick up: the moves worth making, everyone who is free, or this week's best at the positions you churn.
struct WaiversPart: View {
    enum Listing: String, CaseIterable {
        case moves = "Moves", free = "Free agents", stream = "Streamers"
    }

    let league: League
    @State private var listing = Listing.moves
    @State private var free = FreeAgentList.Filter()
    @State private var stream = StreamerList.Filter()

    var body: some View {
        let show = OptionMenu("Show", selection: $listing, options: Listing.allCases.map { .init($0, $0.rawValue) })
        switch listing {
        case .moves: MoveList(league: league, show: show)
        case .free: FreeAgentList(league: league, show: show, filter: $free)
        case .stream: StreamerList(league: league, show: show, filter: $stream)
        }
    }
}

typealias ListingMenu = OptionMenu<WaiversPart.Listing>

/// Menus in a row, or one under another where they don't fit.
struct Menus<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 20) { content }
            VStack(alignment: .leading, spacing: 0) { content }
        }
    }
}

// ---------- Moves ----------

private struct MoveList: View {
    let league: League
    let show: ListingMenu

    var body: some View {
        Asked(league, about: .part(.waivers)) {
            try await league.ask(.waivers)
        } content: { slice in
            PartPage(league: league) {
                Panel {
                    show
                    if let faab = slice.faab { Text(TeamWords.budget(faab)).detailed() }
                    if let note = slice.note { Callout(.insight, title: note.title, note.body) }
                    if slice.hold { Callout(.insight, TeamWords.hold) }
                }
                ForEach(TeamWords.groups(slice.moves), id: \.title) { group in
                    Panel(group.title) { Lines(group.moves) { row($0) } }
                }
                if slice.moves.isEmpty { EmptyState("Nothing to Do", icon: .check, detail: "Nobody free beats your starters by enough to matter.").padding(.top, 60) }
            }
        }
    }

    private func row(_ move: WaiverMove) -> some View {
        let of = TeamWords.of(move.gainOf)
        return PlayerLine(
            move.player, detail: TeamWords.doing(move), note: move.text, opens: .waiver(move.player.id),
            said: ["\(Spoken.figure(move.gain.text)) \(of.replacingOccurrences(of: "pts/wk", with: "points a week"))", TeamWords.doing(move), move.text]
        ) {
            Text(move.gain.text).textRole(.rowFigure).toned(move.tone == .pos ? .pos : .neutral).lineLimit(1)
            Text(of).detailed().lineLimit(1)
        }
    }
}

// ---------- Free agents ----------

private struct FreeAgentList: View {
    struct Filter: Hashable {
        // Another list starts from its top again.
        var pos = "ALL" { didSet { limit = Filter.page } }
        var sort = FreeAgentSort.value { didSet { limit = Filter.page } }
        /// How many rows are asked for, which goes up as the end comes near.
        var limit = Filter.page

        static let page = 60
    }

    let league: League
    let show: ListingMenu
    @Binding var filter: Filter

    var body: some View {
        Asked(league, about: .part(.waivers), again: filter) {
            try await league.ask(.freeAgents, FreeAgentsArg(pos: filter.pos, sort: filter.sort, limit: filter.limit))
        } content: { slice in
            PartPage(league: league) {
                Panel {
                    Menus {
                        show
                        OptionMenu("Position", selection: $filter.pos, options: slice.positions.map { .init($0, SearchWords.position($0)) })
                        OptionMenu("Sort", selection: $filter.sort, options: FreeAgentSort.allCases.map { .init($0, TeamWords.sort($0)) })
                    }
                    Text(TeamWords.key(slice.sort)).detailed()
                }
                ForEach(Array(slice.rows.enumerated()), id: \.element.player.id) { index, row in
                    VStack(spacing: 0) {
                        line(row, slice.sort).padding(.vertical, 6)
                        Divider()
                    }
                    .padding(.horizontal, 16)
                    .onAppear { if index == slice.rows.count - 1, slice.rows.count < slice.total { filter.limit = slice.rows.count + Filter.page } }
                }
                if slice.rows.isEmpty { EmptyState("No Free Agents", icon: .nobody).padding(.top, 60) }
            }
        }
    }

    private func line(_ row: FreeAgentRow, _ sort: FreeAgentSort) -> some View {
        let figure = TeamWords.figure(row, sort)
        return PlayerLine(
            row.player, detail: [row.player.nfl, row.standing].compactMap { $0 }.joined(separator: " · "), opens: .waiver(row.player.id),
            said: [row.player.nfl, row.standing, figure.isNone ? nil : "\(Spoken.figure(figure.text)), \(TeamWords.key(sort).lowercased())", row.bid.isNone ? nil : "bid \(row.bid.text)"]
        ) {
            Text(figure.text).textRole(.rowFigure).lineLimit(1)
            if !row.bid.isNone { Text("bid \(row.bid.text)").detailed().lineLimit(1) }
        }
    }
}

// ---------- Streamers ----------

private struct StreamerList: View {
    struct Filter: Hashable {
        /// The engine's first until you pick.
        var pos: String?
        var week: Int?
    }

    let league: League
    let show: ListingMenu
    @Binding var filter: Filter

    var body: some View {
        Asked(league, about: .part(.waivers), again: filter) {
            try await league.ask(.streamers, StreamersArg(pos: filter.pos, week: filter.week, limit: 40))
        } content: { slice in
            PartPage(league: league) {
                Panel {
                    Menus {
                        show
                        if slice.positions.count > 1 {
                            OptionMenu("Position", selection: Binding { slice.pos } set: { filter.pos = $0 }, options: slice.positions.map { .init($0, $0) })
                        }
                        if slice.weeks.count > 1 {
                            OptionMenu("Week", selection: Binding { slice.week } set: { filter.week = $0 }, options: slice.weeks.map { .init($0, "Week \($0)") })
                        }
                    }
                    if let mine = slice.mine { Text("Yours: \(mine.player.name), \(mine.proj.text)").detailed() }
                }
                if let problem = slice.problem {
                    EmptyState("No Streamers", icon: .nobody, detail: problem).padding(.top, 60)
                } else if slice.rows.isEmpty {
                    EmptyState("No Streamers", icon: .nobody, detail: "Nobody free has a projection for week \(slice.week).").padding(.top, 60)
                } else {
                    Panel { Lines(slice.rows) { line($0) } }
                }
            }
        }
    }

    private func line(_ row: StreamLine) -> some View {
        PlayerLine(
            row.player, detail: TeamWords.game(row), note: row.reasons.first.map { [$0.label, $0.text].compactMap { $0 }.joined(separator: ": ") }, opens: .waiver(row.player.id),
            said: [
                "projected \(row.proj.text)", row.vsMine.isNone ? nil : "\(Spoken.figure(row.vsMine.text)) against yours", TeamWords.pick(row),
                WeekWords.spoken(game: row.game), row.reasons.first?.text,
            ]
        ) {
            ScoreText(row.proj.text, .projected)
            if let pick = TeamWords.pick(row) {
                Tag(pick, tone: .accent)
            } else if !row.vsMine.isNone {
                Text("\(row.vsMine.text) vs yours").detailed().lineLimit(1)
            }
        }
    }
}
