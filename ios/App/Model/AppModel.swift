import Client
import Design
import Engine
import Glances
import LeagueModel
import Observation
import Screens
import Slices
import SwiftUI
import WidgetKit
#if TEST_LEAGUES
import TestLeagues
#endif

/// The league that is open, and where in the app you are.
@MainActor @Observable
final class AppModel {
    /// A tab and the trays over it. The last is what is on screen.
    var trail = Trail() { didSet { trail.move(from: oldValue)?.play() } }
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
    var reveal: RevealShown? { didSet { if (reveal == nil) != (oldValue == nil) { (reveal == nil ? Feel.close : .open).play() } } }
    /// The trade being built. It outlives the app, and is there again when its league is.
    private var draft: Draft? { didSet { remembered.draft = draft } }
    /// The one thrown away last, to have back.
    private(set) var discarded: DealArg?
    /// The trades set side by side, in every league.
    private var shelf: [Draft] = [] { didSet { remembered.compared = shelf } }
    /// The shared link that is being opened.
    private var link: SharedLink?
    /// What stood in its way, or who it was opened without.
    var linkNote: LinkNote?
    private(set) var tellsReveal = false { didSet { remembered.tellsReveal = tellsReveal } }
    /// Buttons and choices are heard.
    var sounds = true {
        didSet {
            Feel.isHeard = sounds
            if sounds != oldValue { remembered.sounds = sounds }
        }
    }
    /// The colours it is all in. The widgets have them too.
    var theme = Theme.standard {
        didSet {
            guard theme != oldValue else { return }
            remembered.theme = theme.name
            guard shared != nil else { return }
            Remembered(UserDefaults(suiteName: Glance.group) ?? .standard).theme = theme.name
            WidgetCenter.shared.reloadAllTimelines()
        }
    }
    /// Notifications are off for the app in iOS.
    private(set) var refused = false
    /// Nil in a test league, which must not leave one behind.
    @ObservationIgnored private var notices: Notices?
    /// Where the widgets read from. Nil in a test league, which must not be on them.
    @ObservationIgnored private var shared: URL?
    /// The builder is up.
    var isBuilding = false { didSet { if isBuilding != oldValue { (isBuilding ? Feel.open : .close).play() } } }
    /// It is to open once the tray it was asked for from is gone.
    @ObservationIgnored private var opensBuilder = false
    /// Your matchup is in sight on Week. It waits for the page to rest: the score over the tab bar comes and goes with it,
    /// and one that goes while the bar is growing back leaves the bar small.
    private(set) var seesMatchup = false
    @ObservationIgnored private var inSight = false
    @ObservationIgnored private var scrolls = false
    @ObservationIgnored private var settling: Task<Void, Never>?
    func sight(matchup: Bool? = nil, moving: Bool? = nil) {
        let rests = scrolls && moving == false
        inSight = matchup ?? inSight
        scrolls = moving ?? scrolls
        if scrolls {
            settling?.cancel()
            settling = nil
        } else if rests {
            // The bar is still growing for a moment after the page rests.
            settling = Task { [weak self] in
                try? await Task.sleep(for: .milliseconds(500))
                guard let self, !Task.isCancelled else { return }
                settling = nil
                if seesMatchup != inSight { seesMatchup = inSight }
            }
        } else if settling == nil, seesMatchup != inSight {
            seesMatchup = inSight
        }
    }
    /// The screen's height, which a tray's is measured against.
    var height: CGFloat = 0
    /// The league picked in each season, as long as the app is open. This season is "".
    @ObservationIgnored private var picked: [String: LeagueID] = [:]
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
        defer {
            theme = Theme(named: launch?.theme) ?? Theme(named: remembered.theme) ?? .standard
            sounds = remembered.sounds
            Feel.isHeard = sounds
        }
        get = { try await client.get($0) }
        link = launch?.link.flatMap { SharedLink($0) }
        #if TEST_LEAGUES
        if let launch, launch.recorded {
            home = Recorded.home()
            if launch.clean { home.startOver() }
            make = { Recorded.league(in: $0) }
            get = { Recorded.reply($0) }
            now = { Recorded.now }
            (draft, shelf) = (remembered.draft, remembered.compared)
            if let last = remembered.league { open(last) }
            return
        }
        #endif
        #if TEST_LEAGUES
        if let launch, let name = launch.fixture, let test = TestLeague.open(name, state: launch.state.flatMap { TestLeague.State(rawValue: $0) }) {
            // What is chosen in it isn't what the app opens next time.
            home = Recorded.home()
            (kept, league, now) = (test.league, test.league, test.now)
            draft = launch.draft ? remembered.draft : nil
            shelf = launch.draft ? remembered.compared : []
            test.league.open(test.arg)
            return
        }
        #endif
        home = Home(URL.applicationSupportDirectory.appending(path: "league"), defaults: .standard, domain: Bundle.main.bundleIdentifier ?? "")
        guard let launch else { return }
        (draft, shelf, tellsReveal) = (remembered.draft, remembered.compared, remembered.tellsReveal)
        shared = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Glance.group)
        notices = Notices { [weak self] in self?.follow($0) }
        if let asked = launch.league ?? remembered.league { open(asked) }
    }

    // ---------- Which league ----------

    /// Opens a league, and it is the one opened next time. The trays go, since what they show is the last one's.
    func choose(_ asked: LoadArg) {
        var asked = asked
        if let now = league?.asked, now.username == asked.username, now.provider == asked.provider {
            picked[now.season ?? ""] = now.leagueId
            // A season is asked for without a league. Back in one you had picked a league in, it is that one again.
            if asked.leagueId == nil { asked.leagueId = picked[asked.season ?? ""] }
        } else {
            picked = [:]
        }
        (trail, whatIf, discarded) = (Trail(tab: trail.tab), nil, nil)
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

    // ---------- The trade being built ----------

    /// Nil without one in this league.
    var deal: DealArg? {
        guard let draft, let settings = league?.settings, draft.belongs(to: settings) else { return nil }
        return draft.deal
    }
    /// Your side alone, to pick a partner for.
    var emptyDeal: DealArg? { me.map { DealArg(teams: [$0.id]) } }
    func edit(_ deal: DealArg) {
        guard let settings = league?.settings else { return }
        (draft, discarded) = (Draft(deal, in: settings), nil)
    }
    /// Opens the builder on this trade, or on the one there is.
    func build(_ deal: DealArg? = nil) {
        guard let deal = deal ?? self.deal ?? emptyDeal else { return }
        edit(deal)
        if hasTray {
            opensBuilder = true
            trail.close()
        } else {
            isBuilding = true
        }
    }
    func trayLeft() { if opensBuilder { (opensBuilder, isBuilding) = (false, true) } }
    func discard() {
        (discarded, draft, isBuilding) = (deal, nil, false)
        Feel.discard.play()
    }

    // ---------- Shared links ----------

    func follow(_ url: URL) {
        // A widget was tapped.
        if url == Glance.link { return trail.open(.tab(.week)) }
        if let link = SharedLink(url) { self.link = link }
    }
    /// Changes when there is something to do about the link: it has come, or a league is ready for it.
    var linkStep: LinkStep? {
        guard let link, let league, let settings = league.settings, league.stage == .ready else { return nil }
        return LinkStep(link: link, league: settings.leagueId)
    }
    /// Opens the link in its league, by way of that league when it is another of yours.
    func openLink() async {
        guard let link, let league, let asked = league.asked, let settings = league.settings, linkStep != nil else { return }
        switch link.way(from: asked, settings) {
        case .open(let other):
            choose(other)
            return
        case .nowhere: linkNote = LinkNote(title: "Can’t Open That Link", text: SharedLink.elsewhere)
        case .here:
            trail.close()
            switch link.what {
            case .reveal(let week):
                guard let slice = try? await league.ask(.reveal, RevealArg(week: week)) else { return }
                if let week = slice.week { reveal = RevealShown(week: week, seen: slice.seen) } else { linkNote = LinkNote(title: "Can’t Open That Link", text: slice.note ?? "") }
            case .trade(let text):
                guard let slice = try? await league.ask(.openTrade, OpenTradeArg(text)) else { return }
                if let deal = slice.deal, me != nil {
                    // It opens once the note has been read.
                    if let note = slice.note { linkNote = LinkNote(title: "The Trade Has Changed", text: note, deal: deal) } else { open(shared: deal) }
                } else {
                    linkNote = LinkNote(title: "Can’t Open That Link", text: slice.note ?? "You have no team in that league.")
                }
            }
        }
        self.link = nil
    }
    /// In the builder. The one being built there can be had back.
    func open(shared deal: DealArg) {
        let had = self.deal
        build(deal)
        if let had, had.terms != deal.terms, !had.terms.isEmpty { discarded = had }
    }

    // ---------- The Tuesday notification ----------

    /// Nil when it isn't wanted, or nothing is on its way.
    var notice: RevealNotice? {
        guard tellsReveal, let slice = league?.week?.slice, let settings = league?.settings else { return nil }
        return RevealNotice(slice, settings, now: now())
    }
    func setNotice() { if let notice { notices?.set(notice) } }
    /// Turns it on, if iOS lets it, or off.
    func tellReveal(_ on: Bool) async {
        refused = on ? await notices?.allowed() != true : false
        tellsReveal = on && !refused
        if !tellsReveal { notices?.clear() }
    }

    // ---------- The widgets ----------

    /// What they are to show: the week, as old as its newest score.
    var glance: Glance? {
        guard let league, let week = league.week else { return nil }
        return Glance(week.slice, at: max(week.at, league.scored ?? .distantPast))
    }
    /// Redrawing them is free while the app is open.
    func setGlance() {
        guard let glance, let shared, (try? glance.write(in: shared)) != nil else { return }
        WidgetCenter.shared.reloadAllTimelines()
    }

    // ---------- Trades side by side ----------

    /// This league's, in the order they were added.
    var compared: [DealArg] {
        guard let settings = league?.settings else { return [] }
        return shelf.filter { $0.belongs(to: settings) }.map(\.deal)
    }
    func isCompared(_ deal: DealArg) -> Bool { compared.contains { $0.terms == deal.terms } }
    /// Puts a trade with the others, or takes it out.
    func compare(_ deal: DealArg) {
        guard let settings = league?.settings else { return }
        let one = Draft(deal, in: settings)
        if isCompared(deal) { shelf.removeAll { $0.isSame(as: one) } } else if compared.count < CompareWords.most { shelf.append(one) }
    }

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
        (league, trail, whatIf, draft, discarded, shelf, tellsReveal, theme) = (nil, Trail(), nil, nil, nil, [], false, .standard)
        sounds = true
        Feel.discard.play()
        notices?.clear()
        if let shared {
            Glance.clear(in: shared)
            WidgetCenter.shared.reloadAllTimelines()
        }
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

extension Trail {
    /// What going from one place to the next feels like. The parts of a tab have their own.
    fileprivate func move(from old: Trail) -> Feel? {
        if tray != old.tray { return trays.count > old.trays.count ? .open : .close }
        return tab == old.tab ? nil : .tick
    }
}

/// A shared link, and the league that is open as it comes.
struct LinkStep: Equatable {
    let link: SharedLink
    let league: LeagueID
}

/// What to say about a shared link.
struct LinkNote {
    let title: String
    let text: String
    /// The trade to open after it.
    var deal: DealArg?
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
