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
        NavigationStack {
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
            .background(Color.page)
            .navigationTitle(league.week.map { WeekWords.title($0.slice) } ?? "Week")
            .toolbar { LeagueMenu() }
        }
    }

    private func page(_ shown: Shown<WeekSlice>) -> some View {
        ScrollView {
            VStack(spacing: 0) {
                FreshnessLine(league: league, shown: shown)
                ForEach(WeekSection.order(shown.slice), id: \.self) { section in
                    WeekSectionView(section: section, week: shown.slice)
                }
            }
        }
        .refreshable { await league.refresh() }
    }
}

/// How old the page is, and a way to try again when that is because something failed.
private struct FreshnessLine: View {
    let league: League
    let shown: Shown<WeekSlice>
    @Environment(AppModel.self) private var app

    var body: some View {
        let line = Freshness(
            stage: league.stage, at: shown.at, current: shown.current, scored: league.scored, refreshing: league.refreshing,
            trouble: league.trouble, now: app.now())
        Beside {
            Text(line.text).detailed().accessibilityIdentifier("freshness")
            if line.retry { TryAgain(league: league) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 16)
        .padding(.bottom, 8)
    }
}

private struct TryAgain: View {
    let league: League

    var body: some View {
        Button("Try Again") { Task { await league.retry() } }.contentAction()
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
        case .building, .ready: "Building the model"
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
            EmptyState("Couldn't Open Your League", symbol: "wifi.exclamationmark", detail: why)
            TryAgain(league: league)
            Button("Change League") { app.leave() }.contentAction()
        }
        .padding(.bottom, 24)
    }
}
