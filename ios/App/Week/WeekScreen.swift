import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// How your week is going and what to do about it, in the order the part of the week calls for (`WeekSection`).
struct WeekScreen: View {
    let league: League
    @Environment(AppModel.self) private var app
    /// A week already played, in place of this one.
    @State private var past: Int?
    @State private var choosing = false
    @State private var hold = Hold()
    /// Where the title ends, on the screen.
    @State private var under: CGFloat = 0

    var body: some View {
        Group {
            if let past, league.week != nil {
                PastWeekPage(week: past, league: league)
            } else if let shown = league.week {
                page(shown)
            } else if case .failed(let why) = league.stage {
                Unopened(why: why, league: league)
            } else {
                LoadingTile(league.stage.icon, said: league.stage.words)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .safeAreaBar(edge: .top, spacing: 0) {
            let week = league.week?.slice
            TabHead(title: past.map { "Week \($0)" } ?? week.map(WeekWords.title) ?? "Week", isOpen: week?.past.isEmpty == false ? $choosing : nil, finger: Binding { hold.finger } set: { hold.finger = $0 }) {
                LeagueButton()
            }
            .overPage()
            .onGeometryChange(for: CGFloat.self) { $0.frame(in: .global).maxY } action: { under = $0 }
        }
        .scrollEdgeEffectStyle(.soft, for: .top)
        .background(Ink.page)
        .overlay { if choosing, let week = league.week?.slice { weeks(week) } }
        .motion(.move, value: choosing)
        .onChange(of: league.asked) { (past, choosing) = (nil, false) }
    }

    /// Over the page, from the title. A touch anywhere else closes it.
    private func weeks(_ week: WeekSlice) -> some View {
        GeometryReader { space in
            let top = under - space.frame(in: .global).minY
            ZStack(alignment: .topLeading) {
                Color.clear.contentShape(Rectangle())
                    .gesture(DragGesture(minimumDistance: 0).onEnded { _ in choosing = false })
                    .accessibilityHidden(true)
                Weeks(stops: WeekWords.stops(week).reversed().map(\.drawn), past: $past, hold: hold, room: space.size.height - top - 12) { choosing = false }
                    .padding(.horizontal, Card.margin)
                    .padding(.top, top)
            }
        }
        .accessibilityAddTraits(.isModal)
        .accessibilityAction(.escape) { choosing = false }
        .transition(.scale(scale: 0.9, anchor: .init(x: 0.2, y: 0.1)).combined(with: .opacity))
    }

    private func page(_ shown: Shown<WeekSlice>) -> some View {
        let fresh = Freshness(
            stage: league.stage, at: shown.at, current: shown.current, scored: league.scored, refreshing: league.refreshing, trouble: league.trouble ?? league.scoresTrouble, now: app.now())
        return PullPage { await league.pulled() } content: {
            VStack(spacing: 0) {
                // What is wrong or out of date comes before what it is about. Otherwise it is only good to know.
                if fresh.retry || !shown.current { FreshnessLine(line: fresh, league: league) }
                ForEach(WeekSection.order(shown.slice), id: \.self) { section in
                    WeekSectionView(section: section, week: shown.slice, league: league)
                }
                if !fresh.retry, shown.current { FreshnessLine(line: fresh, league: league) }
            }
        }
    }
}

/// The finger on the title. It moves with every touch, so only the menu under it reads it.
@MainActor @Observable private final class Hold { var finger: HeldFinger? }

private struct Weeks: View {
    let stops: [WeekStop]
    @Binding var past: Int?
    let hold: Hold
    let room: CGFloat
    let close: () -> Void

    var body: some View { WeekMenu("Week", stops, selection: $past, finger: hold.finger, room: room, close: close) }
}

/// A week already played: your matchup in it and who started for you, and how the others went.
private struct PastWeekPage: View {
    let week: Int
    let league: League

    var body: some View {
        Asked(league, about: .tab(.week), again: week) {
            try await league.ask(.pastWeek, PastWeekArg(week))
        } content: { (slice: PastWeekSlice) in
            ScrollView {
                VStack(spacing: 0) {
                    if let row = slice.matchup { opens(row) { MatchupHeader(row: row) } }
                    if !slice.starters.isEmpty {
                        Panel("Your Starters") {
                            Lines(slice.starters) { side in
                                if let player = side.player {
                                    // How he is today says nothing of then.
                                    Opens(.player(player.id), said: Spoken.sentence([player.name, side.score.spoken])) {
                                        ListRow(player.full, detail: player.pos) { Face(player: player, marked: false) } figures: { ScoreText(side.score) }
                                    }
                                }
                            }
                        }
                    }
                    if !slice.others.isEmpty {
                        GroupTitle(slice.matchup == nil ? "Matchups" : "Other Matchups")
                        ForEach(slice.others.enumerated(), id: \.offset) { _, row in
                            opens(row) { ScorePair(ScoreSide(row.a, in: row), ScoreSide(row.b, in: row), small: true) }
                        }
                    }
                }
            }
            // Another week starts at its top.
            .id(slice.week)
        }
    }

    private func opens(_ row: MatchupRow, @ViewBuilder _ label: () -> some View) -> some View {
        Opens(.matchup(row.a.team.id, row.b.team.id, week: week), said: MatchupHeader.spoken(row), press: .tile, label: label).onPage()
    }
}

extension WeekWords.Stop {
    fileprivate var drawn: WeekStop { WeekStop(week, name: name, mark: mark, tone: Tone(result), spoken: spoken) }
}

/// How old the page is, and a way to try again when that is because something failed.
private struct FreshnessLine: View {
    let line: Freshness
    let league: League

    var body: some View {
        Beside {
            Text(line.text).textRole(.detail).foregroundStyle(line.retry ? Ink.detail : .faint).multilineTextAlignment(line.retry ? .leading : .center).morphs(line.text)
                .frame(maxWidth: .infinity, alignment: line.retry ? .leading : .center)
                .accessibilityIdentifier("freshness")
            if line.retry { TryAgain(league: league) }
        }
        .onPage()
    }
}

private struct TryAgain: View {
    let league: League
    var main = false

    var body: some View {
        Button("Try Again") { Task { await league.retry() } }.contentAction(main: main)
    }
}

/// A first visit that didn't work.
private struct Unopened: View {
    let why: String
    let league: League
    @Environment(AppModel.self) private var app

    var body: some View {
        VStack(spacing: 12) {
            EmptyState("Couldn’t Open Your League", icon: .offline, detail: why)
            TryAgain(league: league, main: true)
            Button("Open Settings") { app.trail.open(.settings) }.contentAction()
        }
        .padding(.bottom, 24)
    }
}
