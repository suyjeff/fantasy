import Design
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
            if let league = app.league, !app.isOpening {
                Tabs(app: app, league: league)
            } else {
                Onboarding()
            }
        }
        // One page all along, on one ground: what is on it changes, and nothing comes over it.
        .animation(.fade, value: app.league == nil || app.isOpening)
        .background(Ink.page)
        .onChange(of: app.isOpening) { _, isOpening in if !isOpening { app.arrived() } }
        .environment(app)
        .onOpenURL { app.follow($0) }
        .onChange(of: app.readLeague.map { [$0.leagueId.rawValue, $0.league] }, initial: true) {
            app.nameLeague()
            app.readOthers()
        }
        .onChange(of: app.notice, initial: true) { app.setNotice() }
        .onChange(of: app.glance, initial: true) { app.setGlance() }
        .task(id: app.linkStep) { await app.openLink() }
        .alert(app.linkNote?.title ?? "", isPresented: Binding { app.linkNote != nil } set: { if !$0 { app.linkNote = nil } }, presenting: app.linkNote) { note in
            Button(note.deal == nil ? "OK" : "Open It") { if let deal = note.deal { app.open(shared: deal) } }
            if note.deal != nil { Button("Cancel", role: .cancel) {} }
        } message: { note in
            Text(note.text)
        }
        .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { app.height = $0 }
        .onChange(of: phase, initial: true) { _, phase in app.seen(phase != .background) }
    }
}

/// The app's five places (plans/ios/PLAN.md, "Navigation"), and the one tray over them.
private struct Tabs: View {
    @Bindable var app: AppModel
    let league: League
    @Namespace private var space
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    /// Another league, or another season of it, starts each tab again, with nothing of the last one's on it.
    private var place: String? { league.asked?.place }
    /// Not on Week, which has it at the top. One that came and went as the page scrolls left the tab bar small for good.
    private var live: MatchupRow? { app.tab == .week ? nil : league.week.flatMap { WeekWords.live($0.slice) } }

    var body: some View {
        TabView(selection: $app.tab) {
            Tab(value: TabName.week) { WeekScreen(league: league).id(place) } label: { icon(.week, .week) }
            Tab(value: TabName.team) { TeamScreen(league: league).id(place) } label: { icon(.team, .team) }
            Tab(value: TabName.trades) { TradesScreen(league: league).id(place) } label: { icon(.trades, .trades) }
            Tab(value: TabName.league) { LeagueScreen(league: league).id(place) } label: { icon(.league, .league) }
            Tab(value: TabName.search, role: .search) { SearchScreen(league: league).id(place) } label: { icon(.search, .search) }
        }
        .tabBarMinimizeBehavior(.onScrollDown)
        // Your score while games are on, and otherwise the trade you left half built.
        .tabViewBottomAccessory(isEnabled: live != nil || app.deal != nil) {
            if let live { LiveAccessory(row: live) } else if let deal = app.deal { DraftAccessory(deal: deal, league: league).matchedTransitionSource(id: BuilderSource.id, in: space) }
        }
        .sheet(isPresented: $app.hasTray, onDismiss: { app.trayLeft() }) {
            if reduceMotion {
                Tray(app: app, league: league).navigationTransition(.crossFade)
            } else {
                Tray(app: app, league: league)
            }
        }
        .environment(\.revealSpace, space)
        .sheet(isPresented: $app.isBuilding) {
            if reduceMotion {
                Builder(app: app, league: league).navigationTransition(.crossFade)
            } else {
                Builder(app: app, league: league).navigationTransition(.zoom(sourceID: BuilderSource.id, in: space))
            }
        }
        .fullScreenCover(isPresented: $app.isAdding) { Onboarding { app.isAdding = false }.environment(app) }
        .fullScreenCover(item: $app.reveal) { shown in
            if reduceMotion {
                RevealScreen(shown: shown, league: league).navigationTransition(.crossFade)
            } else {
                RevealScreen(shown: shown, league: league).navigationTransition(.zoom(sourceID: RevealSource.id, in: space))
            }
        }
    }

    /// No words under it: the filled one is where you are, and VoiceOver says its name.
    private func icon(_ tab: TabName, _ icon: Icon) -> some View {
        Image(icon, filled: app.tab == tab, said: tab.title).accessibilityLabel(tab.title)
    }
}
