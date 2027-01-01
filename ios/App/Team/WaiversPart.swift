import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Who to add: the ones worth a claim, everyone who is free, or this week's best at the positions you change weekly.
struct WaiversPart: View {
    enum Listing: String, CaseIterable {
        case moves = "Suggested Adds", free = "Free Agents", stream = "Streamers"
    }

    struct Shown {
        var listing = Listing.moves
        fileprivate var free = FreeAgentList.Filter()
        fileprivate var stream = StreamerList.Filter()
    }

    let league: League
    @Binding var shown: Shown

    var body: some View {
        let show = OptionMenu("Show", selection: $shown.listing, options: Listing.allCases.map { .init($0, $0.rawValue) })
        switch shown.listing {
        case .moves: MoveList(league: league, show: show)
        case .free: FreeAgentList(league: league, show: show, filter: $shown.free)
        case .stream: StreamerList(league: league, show: show, filter: $shown.stream)
        }
    }
}

typealias ListingMenu = OptionMenu<WaiversPart.Listing>

// ---------- Suggested adds ----------

private struct MoveList: View {
    let league: League
    let show: ListingMenu

    var body: some View {
        Asked(league, about: .part(.waivers)) {
            try await league.ask(.waivers)
        } content: { slice in
            PartPage(league: league) { page(slice) }
        }
    }

    @ViewBuilder private func page(_ slice: WaiversSlice) -> some View {
        PageHead {
            Beside {
                show
                Spacer(minLength: 0)
                if let faab = slice.faab { MoneyPill(faab.left.text, said: TeamWords.budget(faab)) }
            }
        }
        if let note = slice.note { Panel(note.title) { Text(note.body).prose() } }
        let groups = TeamWords.groups(slice.moves, week: league.week?.slice.week)
        if groups.isEmpty {
            EmptyState("No Adds Suggested", icon: .check, detail: "No free agent would improve your lineup. See Free Agents for everyone available.").padding(.top, 60)
        } else {
            if slice.hold, (slice.faab?.left.n ?? 0) > 0 { Banner(TeamWords.hold, icon: .info).onPage() }
            ForEach(groups, id: \.title) { group in
                Panel(group.title, badge: badge(group.kind)) { Text(group.counts) } content: { Lines(group.moves, id: { $0.player.id }) { row($0) } }
            }
        }
    }

    private func badge(_ kind: WaiverMove.Kind) -> TitleBadge {
        switch kind {
        case .add: TitleBadge(.rise, .pos)
        case .stream: TitleBadge(.stream, .neutral)
        case .stash, .handcuff: TitleBadge(.stash, .warn)
        }
    }

    private func row(_ move: WaiverMove) -> some View {
        PlayerLine(
            move.player, detail: TeamWords.about(move), note: move.text, opens: .waiver(move.player.id),
            said: ["\(Spoken.figure(move.gain.text)) \(TeamWords.spoken(gainOf: move.gainOf))", move.bid.map { "bid \($0.bid.text)" }, move.drop.map { "drop \($0.name)" }, move.text]
        ) { RowFigures(move.gain.text, tone: .pos) }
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
        /// How many rows before the end the next ones are asked for, so that they are there when the end is.
        static let early = 20
    }

    let league: League
    let show: ListingMenu
    @Binding var filter: Filter

    var body: some View {
        Asked(league, about: .part(.waivers), again: filter) {
            try await league.ask(.freeAgents, FreeAgentsArg(pos: filter.pos, sort: filter.sort, limit: filter.limit))
        } content: { slice in
            PartPage(league: league) {
                PageHead {
                    FilterRow {
                        show
                        OptionMenu("Position", selection: $filter.pos, options: slice.positions.map { .init($0, SearchWords.position($0)) })
                        OptionMenu("Sort", selection: $filter.sort, options: FreeAgentSort.allCases.map { .init($0, TeamWords.sort($0)) })
                    }
                }
                if !slice.rows.isEmpty { FigureKey("Player", TeamWords.key(slice.sort)) }
                ForEach(slice.rows.enumerated(), id: \.element.player.id) { index, row in
                    line(row, slice.sort)
                        .cardRow(first: false, last: index == slice.rows.count - 1)
                        .onAppear { if index == slice.rows.count - Filter.early, slice.rows.count < slice.total { filter.limit = slice.rows.count + Filter.page } }
                }
                if slice.rows.isEmpty { EmptyState("No Free Agents at This Position", icon: .nobody, detail: "Choose another position.").padding(.top, 60) }
            }
        }
    }

    private func line(_ row: FreeAgentRow, _ sort: FreeAgentSort) -> some View {
        let figure = TeamWords.figure(row, sort)
        return PlayerLine(
            row.player, detail: TeamWords.about(row), opens: .waiver(row.player.id),
            said: [row.player.nfl, row.standing, figure.isNone ? nil : "\(Spoken.figure(figure.text)), \(TeamWords.key(sort))", row.bid.isNone ? nil : "bid \(row.bid.text)"]
        ) {
            switch sort {
            case .week: ScoreText(figure.text, .projected)
            case .gain, .value: RowFigures(figure.text, tone: Tone.of(figure.n ?? 0, edge: 0.05))
            case .trend: RowFigures(figure.text)
            }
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
            PartPage(league: league) { page(slice) }
        }
    }

    @ViewBuilder private func page(_ slice: StreamersSlice) -> some View {
        PageHead {
            FilterRow {
                show
                if slice.positions.count > 1 {
                    OptionMenu("Position", selection: Binding { slice.pos } set: { filter.pos = $0 }, options: slice.positions.map { .init($0, $0) })
                }
                if slice.weeks.count > 1 {
                    OptionMenu("Week", selection: Binding { slice.week } set: { filter.week = $0 }, options: slice.weeks.map { .init($0, "Week \($0)") })
                }
            }
        }
        if let problem = slice.problem {
            EmptyState("No Streamers", icon: .nobody, detail: problem).padding(.top, 60)
        } else if slice.rows.isEmpty {
            EmptyState("No Streamers", icon: .nobody, detail: "No free agent is projected for week \(slice.week). Choose another week.").padding(.top, 60)
        } else {
            Panel("Week \(slice.week)") {
                Text(slice.mine == nil ? "Projected" : "Projected, vs. yours")
            } content: {
                if let mine = slice.mine {
                    Opens(.player(mine.player.id), said: Spoken.sentence([mine.player.spoken, "yours", "projected \(mine.proj.text)"])) {
                        ListRow(mine.player.full, detail: "Yours", mine: true) { Face(player: mine.player) } figures: { ScoreText(mine.proj.text, .projected) }
                    }
                }
                Lines(slice.rows, id: { $0.player.id }) { line($0) }
            }
        }
    }

    private func line(_ row: StreamLine) -> some View {
        let reason = row.reasons.first.map(TeamWords.reason)
        let pick = TeamWords.pick(row)
        return PlayerLine(
            row.player, detail: TeamWords.game(row), note: pick ?? reason, opens: .waiver(row.player.id),
            said: [
                "projected \(row.proj.text)", row.vsMine.isNone ? nil : "\(Spoken.figure(row.vsMine.text)) over yours", pick, WeekWords.spoken(game: row.game),
                row.matchup == .easy ? "easy matchup" : row.matchup == .tough ? "tough matchup" : nil, reason,
            ]
        ) {
            ScoreText(row.proj.text, .projected)
            if !row.vsMine.isNone { Text(row.vsMine.text).textRole(.smallFigure).toned(Tone.of(row.vsMine.n ?? 0, edge: 0.05), neutral: .detail).lineLimit(1) }
        }
    }
}
