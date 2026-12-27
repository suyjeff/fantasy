import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// How your week is going and what to do about it, in the order the part of the week calls for (`WeekSection`).
struct WeekScreen: View {
    let league: League
    @Environment(AppModel.self) private var app

    var body: some View {
        Group {
            if let shown = league.week {
                page(shown)
            } else if case .failed(let why) = league.stage {
                Unopened(why: why, league: league)
            } else {
                Opening(stage: league.stage)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .safeAreaInset(edge: .top, spacing: 0) {
            TabHead(title: league.week.map { WeekWords.title($0.slice) } ?? "Week") { LeagueButton() }
        }
        .background(Ink.page)
    }

    private func page(_ shown: Shown<WeekSlice>) -> some View {
        let fresh = Freshness(
            stage: league.stage, at: shown.at, current: shown.current, scored: league.scored, refreshing: league.refreshing, trouble: league.trouble, now: app.now())
        return ScrollView {
            VStack(spacing: 0) {
                // What is wrong or out of date comes before what it is about. Otherwise it is only good to know.
                if fresh.retry || !shown.current { FreshnessLine(line: fresh, league: league) }
                ForEach(WeekSection.order(shown.slice), id: \.self) { section in
                    WeekSectionView(section: section, week: shown.slice)
                }
                if !fresh.retry, shown.current { FreshnessLine(line: fresh, league: league) }
            }
        }
        .scrollEdgeEffectHidden(true, for: .top)
        .onScrollPhaseChange { _, phase in app.sight(moving: phase != .idle) }
        .refreshable { await league.pull() }
    }
}

/// How old the page is, and a way to try again when that is because something failed.
private struct FreshnessLine: View {
    let line: Freshness
    let league: League

    var body: some View {
        Beside {
            Text(line.text).detailed().multilineTextAlignment(line.retry ? .leading : .center)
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

/// A first visit, until there is a week to show.
private struct Opening: View {
    let stage: League.Stage

    var body: some View {
        VStack(spacing: 12) {
            ProgressView()
            Text(doing).detailed().multilineTextAlignment(.center)
        }
        .padding(16)
    }

    private var doing: String {
        switch stage {
        case .opening(let step) where !step.isEmpty: step
        case .building, .ready: "Working out the odds"
        default: "Opening your league"
        }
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
