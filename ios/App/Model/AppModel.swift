import Client
import Engine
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
    /// The results picked on the race, while it is being played with. Nil shows it as it is.
    var whatIf: WhatIfArg?
    /// The week whose reveal is up, over everything.
    var reveal: RevealShown?
    /// The screen's height, which a tray's is measured against.
    var height: CGFloat = 0
    /// The time where the league is: a test league's stands still.
    @ObservationIgnored private(set) var now: @Sendable () -> Date = { Date() }

    @ObservationIgnored private let home: Home
    @ObservationIgnored private var make: @MainActor (Home) -> League = { League(in: $0) }
    /// For finding a league before there is one: nothing it reads is kept.
    @ObservationIgnored private var get: @Sendable (URL) async throws -> FetchReply
    @ObservationIgnored private let moments = Moments()
    @ObservationIgnored private var inFront = false
    /// The one that lives in `home`, from the first time it is needed: a second would write over its files.
    @ObservationIgnored private var kept: League?
    private var remembered: Remembered { Remembered(home.defaults) }

    /// Opens what the app was launched with, or the last league picked; nil opens nothing.
    init(_ launch: Launch?) {
        let client = Client(folder: nil, site: nil)
        get = { try await client.get($0) }
        #if TEST_LEAGUES
        if let launch, launch.recorded {
            home = Recorded.home()
            if launch.clean { home.startOver() }
            make = { Recorded.league(in: $0) }
            get = { Recorded.reply($0) }
            now = { Recorded.now }
            if let last = remembered.league { open(last) }
            return
        }
        #endif
        #if TEST_LEAGUES
        if let launch, let name = launch.fixture, let test = TestLeague.open(name, state: launch.state.flatMap { TestLeague.State(rawValue: $0) }) {
            // What is chosen in it isn't what the app opens next time.
            home = Recorded.home()
            (kept, league, now) = (test.league, test.league, test.now)
            test.league.open(test.arg)
            return
        }
        #endif
        home = Home(URL.applicationSupportDirectory.appending(path: "league"), defaults: .standard, domain: Bundle.main.bundleIdentifier ?? "")
        guard let launch else { return }
        if let asked = launch.league ?? remembered.league { open(asked) }
    }

    // ---------- Which league ----------

    /// Opens a league, and it is the one opened next time. The trays go, since what they show is the last one's.
    func choose(_ asked: LoadArg) {
        (trail, whatIf) = (Trail(tab: trail.tab), nil)
        price(asked)
    }
    /// The same league, priced another way.
    func price(_ asked: LoadArg) {
        remembered.league = asked
        open(asked)
    }
    private func open(_ asked: LoadArg) {
        let league = lived()
        self.league = league
        league.open(asked)
        league.inFront = inFront
    }
    private func lived() -> League {
        let league = kept ?? make(home)
        kept = league
        return league
    }

    func leagues(of username: String) async throws -> [Finder.Found] { try await Finder(get: get).leagues(of: username) }
    func findEspn(_ id: LeagueID) async throws -> EspnFound { try await lived().findEspn(id) }

    // ---------- What is kept ----------

    /// Lets go of everything that can be read again, and reads it.
    func clearCache() {
        let asked = league?.asked
        shut()
        home.clearFiles()
        if let asked { open(asked) }
    }
    /// As it was before the app was first opened.
    func startOver() {
        shut()
        home.startOver()
        (league, trail, whatIf) = (nil, Trail(), nil)
    }
    private func shut() {
        kept?.close()
        kept = nil
        // The pictures.
        URLCache.shared.removeAllCachedResponses()
    }

    /// Whether the app is on screen. Leaving it saves the league, which takes a moment more than iOS gives by itself.
    func seen(_ inFront: Bool) {
        self.inFront = inFront
        if !inFront, league != nil { moments.take() }
        league?.inFront = inFront
    }

    var me: TeamRef? { league?.settings?.team }
}

/// A reveal to play, or one already seen to look at.
struct RevealShown: Identifiable, Equatable {
    let week: Int
    let seen: Bool
    var id: Int { week }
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
