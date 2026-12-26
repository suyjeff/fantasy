import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// The week's Power Rank, over everything and in black: the model's face, the ranking from last place up, and what
/// happened that week under it.
struct RevealScreen: View {
    let shown: RevealShown
    let league: League
    /// Goes up once the odds before and after the week are in.
    @State private var counted = 0
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Asked(league, about: .part(.power), again: counted) {
                try await league.ask(.reveal, RevealArg(week: shown.week))
            } content: { slice in
                if slice.teams.isEmpty {
                    EmptyState("Week \(shown.week) Power Rank", icon: .lock, detail: slice.note)
                } else {
                    RevealPage(slice: slice, seen: shown.seen) { Task { try? await league.sawReveal(week: shown.week) } }
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background { ZStack { Color.black; DotGrid() }.ignoresSafeArea() }
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { Button { dismiss() } label: { Label("Close", icon: .close) } }
                ToolbarItem(placement: .principal) { Text("Week \(shown.week) Power Rank").textRole(.trayTitle).accessibilityAddTraits(.isHeader) }
            }
        }
        .environment(\.colorScheme, .dark)
        .preferredColorScheme(.dark)
        .task(id: league.round) {
            // The ranking stands without them.
            do { for try await _ in try await league.run(.revealOdds(RevealArg(week: shown.week))) { counted += 1 } } catch {}
        }
    }
}

private struct RevealPage: View {
    let slice: RevealSlice
    /// Everyone has been in once: the league is told, and the page can be scrolled.
    let done: () -> Void
    private let stage: RevealStage
    private let teams: [RevealTeam]
    @State private var beat: Int
    @State private var held = false
    @State private var drawn = 0.0
    /// Goes up to play it again.
    @State private var turn = 0
    @State private var sound = RevealSound()
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.accessibilityVoiceOverEnabled) private var voiceOver
    @Environment(\.dynamicTypeSize) private var size

    init(slice: RevealSlice, seen: Bool, done: @escaping () -> Void) {
        self.slice = slice
        self.done = done
        stage = RevealStage(slice)
        teams = RevealStage.ranked(slice)
        _beat = State(initialValue: seen ? stage.end : 0)
    }

    private var over: Bool { beat >= stage.end }

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                ranking.overlay { if beat == 0 { face.transition(.opacity) } }
                if over { recap.transition(.opacity) }
            }
            .motion(.fade, value: over)
            .motion(.fade, value: beat == 0)
        }
        .scrollDisabled(!over)
        .overlay {
            // Over the rows, so a tap anywhere finishes it and a finger held down stops it.
            if !over {
                Color.clear.contentShape(Rectangle())
                    .onTapGesture { beat = stage.end }
                    .onLongPressGesture(minimumDuration: 0.3, perform: {}, onPressingChanged: { held = $0 })
                    .accessibilityElement()
                    .accessibilityLabel("Skip to the ranking")
                    .accessibilityAddTraits(.isButton)
                    .accessibilityAction { beat = stage.end }
                    .accessibilityIdentifier("skip")
            }
        }
        .toolbar {
            if over { ToolbarItem(placement: .topBarTrailing) { Button("Replay") { replay() } } }
        }
        .task(id: Playing(turn: turn, held: held)) { await play() }
        .onChange(of: over, initial: true) { _, over in if over { done() } }
        .onChange(of: beat) { old, new in
            // VoiceOver is already talking.
            if voiceOver { return }
            if new == stage.end { sound.play(.ready) } else if old == 0, new == 1 { sound.play(.count) }
        }
        .sensoryFeedback(trigger: beat) { old, new in
            guard new == old + 1, new > 0 else { return nil }
            let team = teams[teams.count - new]
            return team.team.mine ? .success : team.rank == 1 ? .tap : .tick
        }
    }

    private struct Playing: Equatable {
        var turn: Int
        var held: Bool
    }

    private func play() async {
        if !over { sound.prepare() }
        // Nothing moves for anyone who asked for that, or who is listening.
        if reduceMotion || voiceOver || size.isAccessibilitySize { beat = stage.end }
        if beat == 0 { withAnimation(.linear(duration: 1.4)) { drawn = 1 } }
        while !held, !over {
            do { try await Task.sleep(for: .seconds(stage.beats[beat].hold)) } catch { return }
            if !over { beat += 1 }
        }
    }
    private func replay() {
        (beat, drawn) = (0, 0)
        turn += 1
    }

    // ---------- The model ----------

    private var face: some View {
        VStack(spacing: 14) {
            Monke(progress: drawn).frame(width: 220)
            Text("M.O.N.K.E.").textRole(.statFigure)
            Text("Many Orangutans Nervously Keyboarding Estimates").detailed().multilineTextAlignment(.center)
        }
        .padding(24)
        .accessibilityHidden(true)
    }

    // ---------- The ranking ----------

    private var ranking: some View {
        VStack(spacing: 0) {
            ForEach(Array(teams.enumerated()), id: \.element.team.id) { index, team in
                let here = stage.shows(place: index, of: teams.count, at: beat)
                RankRow(team: team)
                    .opacity(here ? 1 : 0)
                    .offset(y: here ? 0 : -24)
                    .scaleEffect(here ? 1 : 0.96)
                    .motion(.move, value: here)
                    .accessibilityHidden(!here)
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
    }

    // ---------- The week ----------

    @ViewBuilder private var recap: some View {
        ShareRanking(slice: slice, teams: teams)
        if let mine = teams.first(where: { $0.team.mine }) {
            Panel("Your Week") {
                StatGrid(stats(mine))
                Reasons(reasons(mine))
            }
        }
        if !slice.awards.isEmpty {
            Panel("Awards") {
                Lines(slice.awards) { award in
                    Beside {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(award.label).textRole(.rowName)
                            Text(RevealWords.who(award)).detailed()
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        Text(RevealWords.value(award)).textRole(.rowFigure)
                    }
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(Spoken.sentence([award.label, RevealWords.who(award).replacingOccurrences(of: "→", with: "to"), Spoken.figure(RevealWords.value(award))]))
                }
            }
        }
        if !slice.stars.isEmpty {
            Panel("Best at Each Position") {
                Lines(slice.stars) { star in
                    HStack(spacing: 10) {
                        Face(player: star.player)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(star.player.name).textRole(.rowName)
                            HStack(spacing: 6) {
                                PosTag(star.pos)
                                Text(star.started ? star.team.name : "\(star.team.name)'s bench").detailed()
                            }
                        }
                        Spacer(minLength: 8)
                        Text(star.pts.text).textRole(.rowFigure).lineLimit(1)
                    }
                    .accessibilityElement(children: .combine)
                }
            }
        }
        if !slice.games.isEmpty {
            Panel("Results") {
                Lines(slice.games) { game in
                    VStack(spacing: 4) {
                        side(game.a, game.pa, won: game.winner == game.a.id)
                        side(game.b, game.pb, won: game.winner == game.b.id)
                    }
                    .accessibilityElement(children: .combine)
                }
            }
        }
    }

    private func stats(_ mine: RevealTeam) -> [StatItem] {
        var out = [
            StatItem("Scored", mine.points.text, note: .plain("\(Figures.place(mine.weekRank)) of \(teams.count)")),
            StatItem("Expected", mine.expected.text),
            StatItem("Best lineup", mine.accuracy.text, note: .plain("\(mine.bench.text) left on the bench")),
        ]
        if let after = mine.oddsAfter, let odds = RevealWords.odds(mine) { out.append(StatItem("Playoff odds", after.text, note: .plain(odds))) }
        return out
    }
    private func reasons(_ mine: RevealTeam) -> [Reason] {
        var out = mine.reasons.map { Reason(RevealWords.reason($0), $0.tone.drawn) }
        if let miss = mine.miss { out.append(Reason(RevealWords.miss(miss), miss.decisive ? .neg : .warn)) }
        return out
    }

    private func side(_ team: TeamRef, _ points: Slices.Figure, won: Bool) -> some View {
        HStack(spacing: 10) {
            Crest(team: team, size: 24)
            Text(team.name).textRole(.rowName).foregroundStyle(won ? Color.primary : Color.ink(.detail))
            Spacer(minLength: 8)
            Text(points.text).textRole(.rowFigure).foregroundStyle(won ? Color.primary : Color.ink(.detail)).lineLimit(1)
        }
    }
}

/// A team in its place: yours boxed with where it was, and the first one crowned.
struct RankRow: View {
    let team: RevealTeam
    /// Whether yours is boxed.
    var marked = true
    @ScaledMetric(relativeTo: .body) private var places = 26.0
    private var mine: Bool { marked && team.team.mine }

    var body: some View {
        HStack(spacing: 10) {
            Text("\(team.rank)").textRole(.rowFigure).foregroundStyle(Color.ink(.detail)).frame(minWidth: places, alignment: .trailing)
            Crest(team: team.team, size: 32)
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 6) {
                    Text(team.team.name).textRole(.rowName).fontWeight(mine ? .semibold : nil)
                    if team.rank == 1 { Crown().frame(width: 22) }
                }
                if mine { Text(RevealWords.from(team)).detailed() }
            }
            Spacer(minLength: 8)
            if let move = RevealWords.move(team) { Text(move).textRole(.detailFigure).toned(team.move > 0 ? .pos : .neg) }
            Text(team.score.text).textRole(.rowFigure).lineLimit(1)
        }
        .padding(.horizontal, 8)
        .frame(minHeight: 48)
        .background { if mine { RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(lineWidth: 2).toned(.accent) } }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Spoken.sentence([Figures.place(team.rank), team.team.name, mine ? "your team" : nil, RevealWords.from(team), "power \(team.score.text)"]))
        .accessibilityIdentifier("rank \(team.rank)")
    }
}

/// Where the reveal grows out of, and shrinks back to.
enum RevealSource {
    static let id = "reveal"
}

extension EnvironmentValues {
    @Entry var revealSpace: Namespace.ID?
}

extension View {
    @ViewBuilder func revealSource(in space: Namespace.ID?) -> some View {
        if let space { matchedTransitionSource(id: RevealSource.id, in: space) } else { self }
    }
}
