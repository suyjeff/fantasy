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
                .background(Ink.page)
                .navigationTitle("Players")
                .toolbarTitleDisplayMode(.inlineLarge)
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
        /// How far from the end the next ones are asked for, so that they are there when it comes.
        static let early = 20
    }
    private struct Listing: Equatable, Sendable {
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
        PullPage { await league.pulled() } content: {
            LazyVStack(spacing: 0) {
                PageHead { filters(slice.positions) }
                if !reads.isEmpty {
                    Panel("Your Projections") {
                        Lines(reads) { read in
                            PlayerLine(read.player, detail: SearchWords.lasts(read), said: ["your projection", Spoken.figure(read.read.text), SearchWords.lasts(read)]) {
                                RowFigures(read.read.text, tone: .accent)
                            }
                        }
                    }
                }
                if !slice.rows.isEmpty { FigureKey("Player", SearchWords.key(slice.basis)) }
                ForEach(slice.rows, id: \.player.id) { row in
                    RankedPlayer(row: row, basis: slice.basis)
                        .cardRow(first: false, last: row.player.id == slice.rows.last?.player.id)
                        .onAppear { if row.rank >= slice.rows.count - Filter.early, slice.rows.count < slice.total { filter.limit = slice.rows.count + Filter.page } }
                }
                if slice.rows.isEmpty { EmptyState("No Players Match", icon: .nobody, detail: "Change the position or the availability.").padding(.top, 60) }
            }
        }
    }

    private func filters(_ positions: [String]) -> some View {
        FilterRow {
            OptionMenu("Position", selection: $filter.pos, options: positions.map { .init($0, SearchWords.position($0)) })
            OptionMenu("Availability", selection: $filter.own, options: OwnFilter.allCases.map { .init($0, SearchWords.own($0)) })
            OptionMenu("Weeks", selection: $filter.basis, options: PlayersBasis.allCases.map { .init($0, SearchWords.basis($0)) })
        }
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
                main.isNone ? nil : "\(Spoken.figure(main.text)) \(ahead ? "points a week over a free agent" : "wins added")",
                under.isNone ? nil : "\(Spoken.figure(under.text)) \(ahead ? "projected a week" : "a game")",
            ]
        ) {
            RowFigures(main.text, under: under.isNone ? nil : under.text)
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
                EmptyState("Nothing Matches “\(slice.query)”", icon: .search, detail: "Try a surname, a team or a screen.")
            } else {
                found(slice, places)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Ink.page)
    }

    private func found(_ slice: SearchSlice, _ places: [SearchWords.Place]) -> some View {
        ScrollView {
            VStack(spacing: 0) {
                if !slice.players.isEmpty {
                    Panel("Players") {
                        Lines(slice.players, id: { $0.player.id }) { hit in
                            PlayerLine(
                                hit.player, detail: facts(hit.player.pos, hit.player.nfl, hit.standing), said: [hit.player.nfl, hit.standing]
                            ) {}
                        }
                    }
                }
                if !slice.teams.isEmpty {
                    Panel("Teams") {
                        Lines(slice.teams, id: { $0.team.id }) { hit in
                            TeamLine(team: hit.team, detail: [hit.team.owner, hit.record].filter { !$0.isEmpty }.joined(separator: ", ")) {}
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
            ListRow(place.name, detail: place.on) { IconDisc(place.icon, size: 36) } figures: {}.contentShape(Rectangle())
        }
        .buttonStyle(.row)
        .accessibilityLabel(Spoken.sentence([place.name, place.on.map { "in \($0)" }]))
        .accessibilityIdentifier("open \(place.route.path)")
    }
}

extension SearchWords.Place {
    /// Its tab's, which is how the tab bar shows it.
    fileprivate var icon: Icon {
        let tab: TabName? = switch route {
        case .tab(let tab): tab
        case .part(let part): part.tab
        case .matchup: .week
        default: nil
        }
        return switch tab {
        case .week: .week
        case .team: .team
        case .trades: .trades
        case .league: .league
        case .search: .search
        case nil: .settings
        }
    }
}
