import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Every player ranked, and a field that finds any player, team or screen.
struct SearchScreen: View {
    let league: League
    @State private var text = ""

    var body: some View {
        NavigationStack {
            // Under what is found, so that clearing the field is back where you were in the list.
            Rankings(league: league)
                .accessibilityHidden(!query.isEmpty)
                .overlay {
                    if !query.isEmpty { Results(query: query, league: league) { text = "" } }
                }
                .background(Color.panel)
                .navigationTitle("Players")
                .toolbar { LeagueMenu() }
                .searchable(text: $text, prompt: "Players, teams and screens")
                .autocorrectionDisabled()
        }
    }

    private var query: String { text.trimmingCharacters(in: .whitespacesAndNewlines) }
}

// ---------- The rankings ----------

private struct Rankings: View {
    struct Filter: Hashable {
        // Another list starts from its top again.
        var basis = PlayersBasis.ahead { didSet { limit = Filter.page } }
        var pos = "ALL" { didSet { limit = Filter.page } }
        var own = OwnFilter.all { didSet { limit = Filter.page } }
        /// How many rows are asked for, which goes up as the end comes near.
        var limit = Filter.page

        static let page = 60
    }
    private struct Listing: Sendable {
        var players: PlayersSlice
        var reads: [SettingsSlice.Read]
    }

    let league: League
    @State private var filter = Filter()

    var body: some View {
        Asked(league, about: .tab(.search), again: filter) {
            let players = try await league.ask(.players, PlayersArg(
                basis: filter.basis, pos: filter.pos, own: filter.own, sort: filter.basis == .ahead ? .value : .war, limit: filter.limit))
            return Listing(players: players, reads: try await league.ask(.settings, NoArg()).reads)
        } content: { listing in
            page(listing.players, listing.reads)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private func page(_ slice: PlayersSlice, _ reads: [SettingsSlice.Read]) -> some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                Panel {
                    filters(slice.positions)
                    Text(SearchWords.key(slice.basis)).detailed()
                }
                if !reads.isEmpty {
                    Panel("Your Reads") {
                        Lines(reads) { read in
                            PlayerLine(read.player, detail: SearchWords.lasts(read), said: ["your read", Spoken.figure(read.read.text), SearchWords.lasts(read)]) {
                                Text(read.read.text).textRole(.rowFigure)
                            }
                        }
                    }
                }
                ForEach(slice.rows, id: \.player.id) { row in
                    VStack(spacing: 0) {
                        RankedPlayer(row: row, basis: slice.basis).padding(.vertical, 6)
                        Divider()
                    }
                    .padding(.horizontal, 16)
                    .onAppear { if row.rank == slice.rows.count, slice.rows.count < slice.total { filter.limit = slice.rows.count + Filter.page } }
                }
                if slice.rows.isEmpty { EmptyState("No players", symbol: "person.slash").padding(.top, 60) }
            }
        }
        .refreshable { await league.refresh() }
    }

    private func filters(_ positions: [String]) -> some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 20) { menus(positions) }
            VStack(alignment: .leading, spacing: 0) { menus(positions) }
        }
    }
    @ViewBuilder private func menus(_ positions: [String]) -> some View {
        OptionMenu("Position", selection: $filter.pos, options: positions.map { .init($0, SearchWords.position($0)) })
        OptionMenu("Whose", selection: $filter.own, options: OwnFilter.allCases.map { .init($0, SearchWords.own($0)) })
        OptionMenu("Weeks", selection: $filter.basis, options: PlayersBasis.allCases.map { .init($0, SearchWords.basis($0)) })
    }
}

private struct RankedPlayer: View {
    let row: PlayerRow
    let basis: PlayersBasis

    var body: some View {
        let (main, under) = SearchWords.figures(row, basis)
        let ahead = basis == .ahead
        PlayerLine(
            row.player, detail: SearchWords.detail(row),
            said: [
                row.posRank, row.player.nfl, row.standing,
                main.isNone ? nil : "\(Spoken.figure(main.text)) \(ahead ? "projected a week" : "a game")",
                under.isNone ? nil : "\(Spoken.figure(under.text)) \(ahead ? "over a pickup" : "wins")",
            ]
        ) {
            ScoreText(main.text, ahead ? .projected : .final)
            if !under.isNone { Text(under.text).textRole(.detailFigure).foregroundStyle(Color.ink(.detail)) }
        }
    }
}

// ---------- What is found ----------

private struct Results: View {
    let query: String
    let league: League
    let clear: () -> Void
    @Environment(AppModel.self) private var app

    var body: some View {
        Asked(league, about: .tab(.search), again: query) {
            try await league.ask(.search, SearchArg(query))
        } content: { slice in
            let places = SearchWords.places(slice.pages)
            if slice.players.isEmpty, slice.teams.isEmpty, places.isEmpty {
                EmptyState("Nothing Matches “\(slice.query)”", symbol: "magnifyingglass", detail: "Try a surname, a team or a screen.")
            } else {
                found(slice, places)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.panel)
    }

    private func found(_ slice: SearchSlice, _ places: [SearchWords.Place]) -> some View {
        ScrollView {
            VStack(spacing: 0) {
                if !slice.players.isEmpty {
                    Panel("Players") {
                        Lines(slice.players) { hit in
                            PlayerLine(
                                hit.player, detail: [hit.player.nfl, hit.standing].compactMap { $0 }.joined(separator: " · "), said: [hit.player.nfl, hit.standing]
                            ) {}
                        }
                    }
                }
                if !slice.teams.isEmpty {
                    Panel("Teams") {
                        Lines(slice.teams) { hit in
                            Opens(.team(hit.team.id), said: Spoken.sentence([hit.team.name, hit.team.owner, hit.record])) {
                                HStack(spacing: 10) {
                                    Crest(team: hit.team, size: 36)
                                    line(hit.team.name, [hit.team.owner, hit.record].filter { !$0.isEmpty }.joined(separator: " · "))
                                }
                            }
                        }
                    }
                }
                if !places.isEmpty { Panel("Screens") { Lines(places) { place(of: $0) } } }
            }
        }
        .scrollDismissesKeyboard(.immediately)
    }

    private func place(of place: SearchWords.Place) -> some View {
        Button {
            // This tab is one of the places.
            if place.route == .tab(.search) { clear() }
            app.trail.open(place.route)
        } label: {
            line(place.name, place.on).frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Spoken.sentence([place.name, place.on.map { "in \($0)" }]))
        .accessibilityIdentifier("open \(place.route.path)")
    }

    private func line(_ name: String, _ detail: String?) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(name).textRole(.rowName)
            if let detail { Text(detail).detailed() }
        }
    }
}
