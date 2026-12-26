import LeagueModel
import Screens
import Slices
import SwiftUI

/// The league, or picking one.
struct RootView: View {
    let app: AppModel
    @Environment(\.scenePhase) private var phase

    var body: some View {
        Group {
            if let league = app.league {
                Tabs(app: app, league: league)
            } else {
                ChooseLeague()
            }
        }
        .environment(app)
        .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { app.height = $0 }
        .onChange(of: phase, initial: true) { _, phase in app.seen(phase != .background) }
    }
}

/// The app's five places (plans/ios/PLAN.md, "Navigation"), and the one tray over them.
private struct Tabs: View {
    @Bindable var app: AppModel
    let league: League
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    private var live: MatchupRow? { league.week.flatMap { WeekWords.live($0.slice) } }

    var body: some View {
        TabView(selection: $app.tab) {
            Tab("Week", systemImage: "football", value: TabName.week) { WeekScreen(league: league) }
            Tab("Team", systemImage: "person.3", value: TabName.team) { NothingYet(.team) }
            Tab("Trades", systemImage: "arrow.left.arrow.right", value: TabName.trades) { NothingYet(.trades) }
            Tab("League", systemImage: "trophy", value: TabName.league) { NothingYet(.league) }
            Tab(value: TabName.search, role: .search) { SearchScreen(league: league) }
        }
        .tabBarMinimizeBehavior(.onScrollDown)
        .tabViewBottomAccessory(isEnabled: live != nil) {
            if let live { LiveAccessory(row: live) }
        }
        .sheet(isPresented: $app.hasTray) {
            if reduceMotion {
                Tray(app: app, league: league).navigationTransition(.crossFade)
            } else {
                Tray(app: app, league: league)
            }
        }
    }
}

private struct NothingYet: View {
    let tab: TabName

    init(_ tab: TabName) { self.tab = tab }

    var body: some View {
        NavigationStack {
            ContentUnavailableView("Nothing here yet", systemImage: "square.dashed")
                .navigationTitle(tab.title)
                .toolbar { LeagueMenu() }
        }
    }
}
