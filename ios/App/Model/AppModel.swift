import Client
import LeagueModel
import Observation
import Screens
import Slices
import SwiftUI
#if TEST_LEAGUES
import TestLeagues
#endif

/// The league that is open, and where in the app you are.
@MainActor @Observable
final class AppModel {
    /// A tab and the trays over it. The last is what is on screen.
    var trail = Trail()
    /// The trail as a tab view and a sheet move it.
    var tab: TabName {
        get { trail.tab }
        set { if newValue != trail.tab { trail.open(.tab(newValue)) } }
    }
    var hasTray: Bool {
        get { trail.tray != nil }
        set { if !newValue { trail.close() } }
    }
    /// Nil until one has been picked.
    private(set) var league: League?
    /// The screen's height, which a tray's is measured against.
    var height: CGFloat = 0
    /// A test league: nothing comes from the network, pictures included.
    private(set) var offline = false
    /// The time where the league is: a test league's stands still.
    @ObservationIgnored private(set) var now: @Sendable () -> Date = { Date() }

    @ObservationIgnored private let remembered = Remembered()
    @ObservationIgnored private let moments = Moments()
    @ObservationIgnored private var inFront = false
    /// The one that keeps its files on this phone, from the first league picked on: a second would write over them.
    @ObservationIgnored private var kept: League?

    /// Opens what the app was launched with, or the last league picked; nil opens nothing.
    init(_ launch: Launch?) {
        guard let launch else { return }
        #if TEST_LEAGUES
        if let name = launch.fixture, let test = TestLeague.open(name, state: launch.state.flatMap { TestLeague.State(rawValue: $0) }) {
            (league, offline, now) = (test.league, true, test.now)
            test.league.open(test.arg)
            return
        }
        #endif
        if let asked = launch.league ?? remembered.league { open(asked) }
    }

    /// Opens a league, and it is the one opened next time.
    func pick(_ asked: LoadArg) {
        remembered.league = asked
        open(asked)
    }
    private func open(_ asked: LoadArg) {
        let league = kept ?? League(in: URL.applicationSupportDirectory.appending(path: "league"))
        kept = league
        self.league = league
        league.open(asked)
        league.inFront = inFront
    }
    /// Back to picking one.
    func leave() {
        remembered.league = nil
        league?.inFront = false
        (league, trail) = (nil, Trail())
    }

    /// Whether the app is on screen. Leaving it saves the league, which takes a moment more than iOS gives by itself.
    func seen(_ inFront: Bool) {
        self.inFront = inFront
        if !inFront, league != nil { moments.take() }
        league?.inFront = inFront
    }

    /// Your team, where Week names it.
    var me: TeamRef? {
        guard let row = league?.week?.slice.matchup else { return nil }
        return row.a.team.mine ? row.a.team : row.b.team.mine ? row.b.team : nil
    }
}

/// A little time to finish up once the app is out of sight.
@MainActor
private final class Moments {
    private var id = UIBackgroundTaskIdentifier.invalid

    func take() {
        guard id == .invalid else { return }
        id = UIApplication.shared.beginBackgroundTask(withName: "Save the league") { [weak self] in self?.end() }
        Task {
            try? await Task.sleep(for: .seconds(8))
            end()
        }
    }
    private func end() {
        guard id != .invalid else { return }
        UIApplication.shared.endBackgroundTask(id)
        id = .invalid
    }
}
