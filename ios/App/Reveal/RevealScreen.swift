import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// The week's Power Rank, over everything and in black: the ranking from last place up, and what happened that week under it.
struct RevealScreen: View {
    let shown: RevealShown
    let league: League
    @Environment(\.dismiss) private var dismiss
    @Environment(\.theme) private var theme

    var body: some View {
        NavigationStack {
            Asked(league, about: .part(.power), again: shown.week, betters: .revealOdds(RevealArg(week: shown.week))) {
                try await league.ask(.reveal, RevealArg(week: shown.week))
            } content: { slice in
                if slice.teams.isEmpty {
                    EmptyState("Week \(shown.week) Power Rank", icon: .clock, detail: slice.note)
                } else {
                    RevealPage(slice: slice, week: shown.week, seen: shown.seen) { Task { try? await league.sawReveal(week: shown.week) } }
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background { ZStack { Color.black; DotGrid() }.ignoresSafeArea() }
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { Button { dismiss() } label: { Label("Close", icon: .close) } }
                ToolbarItem(placement: .principal) {
                    Text("Week \(shown.week) Power Rank").textRole(.title).foregroundStyle(Ink.words.color(in: theme)).lineLimit(1).minimumScaleFactor(0.7)
                        .dynamicTypeSize(...DynamicTypeSize.xLarge).accessibilityAddTraits(.isHeader)
                }
            }
        }
        .environment(\.colorScheme, .dark)
        .preferredColorScheme(.dark)
    }
}

private struct RevealPage: View {
    let slice: RevealSlice
    let week: Int
    /// Everyone has been in once: the league is told, and the page can be scrolled.
    let done: () -> Void
    private let stage: RevealStage
    private let teams: [RevealTeam]
    @State private var beat: Int
    @State private var held = false
    /// When the finger came down.
    @State private var pressed: ContinuousClock.Instant?
    /// What the page has to stand in, for rows that all fit while it plays.
    @State private var height: CGFloat = 0
    /// Goes up to play it again.
    @State private var turn = 0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.accessibilityVoiceOverEnabled) private var voiceOver
    @Environment(\.dynamicTypeSize) private var size

    init(slice: RevealSlice, week: Int, seen: Bool, done: @escaping () -> Void) {
        self.slice = slice
        self.week = week
        self.done = done
        stage = RevealStage(slice)
        teams = RevealStage.ranked(slice)
        _beat = State(initialValue: seen ? stage.end : 0)
    }

    private var over: Bool { beat >= stage.end }
    private var landed: Int { stage.landed(at: beat) }

    /// Everyone on one screen, under whoever is presented and over the bar, and never too tight to read.
    private var row: CGFloat {
        let left = height - Presenter.height - 4 - Card.gap * 2 - 16 - 29
        return height > 0 ? min(48, max(34, (left / CGFloat(max(1, teams.count - 1))).rounded(.down))) : 44
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                Presenter(team: stage.presents(teams, at: beat).map { teams[$0] }, count: teams.count, landed: landed)
                    .padding(.top, 4)
                    .onPage()
                ranking.onPage()
                if over { recap.transition(.opacity) }
            }
            .motion(.fade, value: over)
        }
        .scrollDisabled(!over)
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if !over { Meter(Double(landed), of: Double(teams.count)).padding(.horizontal, 32).padding(.vertical, 12) }
        }
        .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { height = $0 }
        .overlay {
            // Over the rows, so a tap anywhere finishes it and a finger held down stops it.
            if !over {
                Color.clear.contentShape(Rectangle())
                    // One let go after a while only wanted to look.
                    .onTapGesture {
                        if let pressed, ContinuousClock.now - pressed >= .milliseconds(300) { return }
                        beat = stage.end
                    }
                    .onLongPressGesture(minimumDuration: .infinity, maximumDistance: .infinity, perform: {}) { isDown in
                        if isDown { pressed = .now }
                        held = isDown
                    }
                    .accessibilityElement()
                    .accessibilityLabel("Skip to the ranking")
                    .accessibilityAddTraits(.isButton)
                    .accessibilityAction { beat = stage.end }
                    .accessibilityIdentifier("skip")
            }
        }
        .toolbar {
            if over {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    Button { replay() } label: { Label("Replay", icon: .replay) }
                    ShareRanking(slice: slice, teams: teams)
                }
            } else {
                ToolbarItem(placement: .topBarTrailing) { Button("Skip") { beat = stage.end } }
            }
        }
        .task(id: Playing(turn: turn, held: held)) { await play() }
        .onChange(of: over, initial: true) { _, over in if over { done() } }
        .onChange(of: beat) { old, new in
            // VoiceOver is already talking.
            if voiceOver { return }
            if new == stage.end { Feel.ready.play() } else if old == 0, new == 1 { Feel.count.play() }
        }
        .onChange(of: landed) { old, new in
            guard new == old + 1 else { return }
            let team = teams[teams.count - new]
            (team.team.mine ? Feel.success : team.rank == 1 ? .tap : .tick).play()
        }
    }

    private struct Playing: Equatable {
        var turn: Int
        var held: Bool
    }

    private func play() async {
        // Nothing moves for anyone who asked for that, or who is listening, and larger type has no room for all of it at once.
        if reduceMotion || voiceOver || size > .xLarge { beat = stage.end }
        while !held, !over {
            do { try await Task.sleep(for: .seconds(stage.beats[beat].hold)) } catch { return }
            if !over { beat += 1 }
        }
    }
    private func replay() {
        beat = 0
        turn += 1
    }

    private var ranking: some View {
        VStack(spacing: 0) {
            // First place is the one over them.
            ForEach(Array(teams.enumerated()).dropFirst(), id: \.element.team.id) { index, team in
                let here = stage.shows(place: index, of: teams.count, at: beat)
                RankRow(team: team, height: row, last: RevealStage.isLast(team.rank, of: teams.count))
                    .opacity(here ? 1 : 0)
                    .offset(y: here ? 0 : -24)
                    .motion(.move, value: here)
                    .accessibilityHidden(!here)
                    .background { if !here { EmptyRank(place: team.rank) } }
            }
        }
        .padding(.vertical, 8)
        .ground(.panel, in: Card.shape)
    }

    // ---------- The week ----------

    @ViewBuilder private var recap: some View {
        if let mine = teams.first(where: \.team.mine) {
            Panel("Your Week \(week)") {
                VStack(alignment: .leading, spacing: 14) {
                    VStack(spacing: Card.seam) { ForEach(inRows(stats(mine), of: 2), id: \.self) { StatCells($0) } }
                    let reasons = reasons(mine)
                    if !reasons.isEmpty { Reasons(reasons) }
                }
            }
        }
        ScoreBreakdown(teams.map { ($0.team, $0.parts) })
        if !slice.awards.isEmpty {
            Panel("Awards") {
                Lines(slice.awards) { award in
                    ListRow(award.label, detail: RevealWords.who(award)) {
                        if let player = award.player { Face(player: player, marked: false) } else if let team = award.team { Crest(team: team, size: 40) }
                    } figures: {
                        RowFigures(award.value.text, unit: award.unit)
                    }
                    .said(Spoken.sentence([award.label, RevealWords.who(award), Spoken.figure(RevealWords.value(award))]))
                }
            }
        }
        if !slice.stars.isEmpty {
            Panel("Best at Each Position") {
                Lines(slice.stars) { star in
                    let whose = star.started ? star.team.name : "\(star.team.name)’s bench"
                    ListRow(star.player.full, detail: "\(star.pos), \(whose)") { Face(player: star.player, marked: false) } figures: { RowFigures(star.pts.text) }
                        .said(Spoken.sentence([star.player.name, Spoken.position(star.pos), whose, "\(star.pts.text) points"]))
                }
            }
        }
        if !slice.games.isEmpty {
            GroupTitle("Results")
            ForEach(slice.games.enumerated(), id: \.offset) { _, game in
                ScorePair(ScoreSide(game.a, game.pa, won: game.winner == game.a.id), ScoreSide(game.b, game.pb, won: game.winner == game.b.id), small: true, titled: true)
                    .said(Spoken.sentence(["\(game.a.name) \(game.pa.text)", "\(game.b.name) \(game.pb.text)", game.winner == game.a.id ? "\(game.a.name) won" : game.winner == game.b.id ? "\(game.b.name) won" : "tied"]))
                    .onPage()
            }
        }
    }

    private func stats(_ mine: RevealTeam) -> [StatItem] {
        var out = [
            StatItem("Scored", mine.points.text, note: .plain("\(Figures.place(mine.weekRank)) of \(teams.count)")),
            StatItem("Projected", mine.expected.text),
            StatItem("Lineup efficiency", mine.accuracy.text, note: .plain("\(mine.bench.text) pts left on the bench")),
        ]
        if let after = mine.oddsAfter, !after.isNone { out.append(StatItem("Playoff odds", after.text, note: RevealWords.odds(mine).map { .plain($0) })) }
        return out
    }
    private func reasons(_ mine: RevealTeam) -> [Reason] {
        var out = mine.reasons.map { Reason(WeekWords.text($0.parts), $0.tone.drawn) }
        if let miss = mine.miss { out.append(Reason(RevealWords.miss(miss), miss.decisive ? .neg : .warn)) }
        return out
    }
}

extension EnvironmentValues {
    /// Where what opens over the tabs grows out of.
    @Entry var zoomSpace: Namespace.ID?
}

extension View {
    @ViewBuilder func zoomSource(_ id: String, in space: Namespace.ID?) -> some View {
        if let space { matchedTransitionSource(id: id, in: space) } else { self }
    }
}
