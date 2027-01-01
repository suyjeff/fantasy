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
    /// The leagues in the app, and which of them is open.
    private(set) var leagues = SavedLeagues() { didSet { if leagues != oldValue, keepsLeagues { remembered.leagues = leagues } } }
    /// Not in a test league, which must not be among them.
    @ObservationIgnored private var keepsLeagues = true
    /// Another league is being found.
    var isAdding = false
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
    /// What is to open once whatever is up has left.
    @ObservationIgnored private var next: (() -> Void)?
    /// The screen's height, which a tray's is measured against.
    var height: CGFloat = 0
    /// The league picked in each earlier season of the open one, as long as the app is open.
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
            (draft, shelf, leagues) = (remembered.draft, remembered.compared, remembered.leagues)
            if let last = remembered.league { open(last) }
            return
        }
        if let launch, let name = launch.fixture, let test = TestLeague.open(name, state: launch.state.flatMap { TestLeague.State(rawValue: $0) }) {
            // What is chosen in it isn't what the app opens next time.
            home = Recorded.home()
            keepsLeagues = false
            leagues.open(test.arg)
            (kept, league, now) = (test.league, test.league, test.now)
            draft = launch.draft ? remembered.draft : nil
            shelf = launch.draft ? remembered.compared : []
            test.league.open(test.arg)
            if let then = launch.then {
                Task {
                    while !isBuilding { try await Task.sleep(for: .seconds(1)) }
                    try await Task.sleep(for: .seconds(3))
                    follow(then)
                }
            }
            return
        }
        #endif
        home = Home(URL.applicationSupportDirectory.appending(path: "league"), defaults: .standard, domain: Bundle.main.bundleIdentifier ?? "")
        guard let launch else { return }
        (draft, shelf, tellsReveal) = (remembered.draft, remembered.compared, remembered.tellsReveal)
        shared = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Glance.group)
        notices = Notices { [weak self] in self?.follow($0) }
        leagues = remembered.leagues
        if let asked = launch.league ?? remembered.league {
            leagues.open(asked)
            open(asked)
        }
    }

    // ---------- Which league ----------

    /// Opens a league, or an earlier season of the open one, and it is what opens next time. The trays go, since what they show is
    /// the last one's.
    func choose(_ asked: LoadArg, named name: String? = nil, arriving: Bool = false) {
        var asked = asked
        let now = league?.asked
        if let season = now?.season { picked[season] = now?.leagueId }
        // A season is asked for without a league. Back in this one it is the league that was open, and in an earlier one the league
        // you had picked there.
        if asked.leagueId == nil { asked.leagueId = asked.season.map { picked[$0] } ?? leagues.open?.arg.leagueId }
        // All of them are priced alike.
        if asked.horizon == nil { (asked.horizon, asked.playoffWeight) = (now?.horizon, now?.playoffWeight) }
        let was = leagues.openID
        leagues.open(asked, name: name)
        if leagues.openID != was { picked = [:] }
        (trail, whatIf, discarded) = (Trail(tab: trail.tab), nil, nil)
        price(asked)
        // One that was read ahead can be there already, and then there is nothing to wait for.
        isArriving = arriving && league?.week == nil
    }
    /// Adds leagues that were found, and opens the first of them.
    func add(_ found: [SavedLeague], arriving: Bool) {
        guard let first = found.first else { return }
        for league in found { leagues.add(league.arg, name: league.name) }
        unread = found.dropFirst().map(\.arg)
        choose(first.arg, named: first.name, arriving: arriving)
    }
    func remove(_ league: SavedLeague) {
        leagues.remove(league.id)
        Feel.discard.play()
    }
    /// The open one as it was read, once it has been. Nil in an earlier season, which goes by another number.
    var readLeague: SettingsSlice? { league?.stage == .ready && league?.asked?.season == nil ? league?.own : nil }
    func nameLeague() {
        guard let readLeague else { return }
        leagues.read(readLeague)
        if keepsLeagues, let last = remembered.league { remembered.league = leagues.again(last) }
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
    /// While a league is being picked: what any of them needs, and then all of the one that is likely to be. With none open yet
    /// that one is opened already, out of sight, so there is little or nothing left to wait for.
    func readAhead(_ likely: LoadArg? = nil) async {
        if let likely, league == nil, likely.provider == .sleeper { lived().open(likely) } else { await lived().readAhead(likely) }
    }
    /// Added with the one that opened, and not read yet.
    @ObservationIgnored private var unread: [LoadArg] = []
    /// Reads them once that one is up, so that going to one of them doesn't wait.
    func readOthers() {
        guard readLeague != nil, !unread.isEmpty else { return }
        let others = unread
        unread = []
        Task {
            try? await Task.sleep(for: .seconds(3))
            for arg in others where leagues.has(arg) { await lived().readAhead(arg) }
        }
    }

    /// A first league has been picked: the page it was picked on stays until there is a week to show, or it fails.
    private var isArriving = false
    var isOpening: Bool {
        guard isArriving, let league, league.week == nil else { return false }
        if case .failed = league.stage { return false }
        return true
    }
    func arrived() { isArriving = false }

    // ---------- The trade being built ----------

    /// Nil without one in this league.
    var deal: DealArg? {
        guard let draft, let settings = league?.own, draft.belongs(to: settings) else { return nil }
        return draft.deal
    }
    /// Your side alone, to pick a partner for.
    var emptyDeal: DealArg? { me.map { DealArg(teams: [$0.id]) } }
    func edit(_ deal: DealArg) {
        guard let settings = league?.own else { return }
        draft = Draft(deal, in: settings)
    }
    /// Opens the builder on this trade, or on the one there is. Another that was being built there can be had back.
    func build(_ deal: DealArg? = nil) {
        guard let deal = deal ?? self.deal ?? emptyDeal else { return }
        if let had = self.deal, had.terms != deal.terms, !had.terms.isEmpty {
            discarded = had
        } else if discarded?.terms == deal.terms {
            discarded = nil
        }
        edit(deal)
        // In the builder that is up, if it is.
        if !isBuilding { alone { self.isBuilding = true } }
    }
    func discard() {
        // One with nothing in it isn't worth having back, and may have taken the place of one that is.
        if let deal, !deal.terms.isEmpty { discarded = deal }
        (draft, isBuilding) = (nil, false)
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
        guard let link, let league, let settings = league.own, league.stage == .ready else { return nil }
        return LinkStep(link: link, league: settings.leagueId, season: settings.season)
    }
    /// Opens the link in its league, by way of that league when it is another of yours.
    func openLink() async {
        guard let link, let league, let asked = league.asked, let settings = league.own, linkStep != nil else { return }
        switch link.way(from: asked, settings, saved: leagues) {
        case .open(let other):
            choose(other)
            return
        case .nowhere: say(LinkNote(title: "Can’t Open That Link", text: SharedLink.elsewhere))
        case .here:
            switch link.what {
            case .reveal(let week):
                guard let slice = try? await league.ask(.reveal, RevealArg(week: week)) else { return }
                if let week = slice.week {
                    alone { self.reveal = RevealShown(week: week, seen: slice.seen) }
                } else {
                    say(LinkNote(title: "Can’t Open That Link", text: slice.note ?? ""))
                }
            case .trade(let text):
                guard let slice = try? await league.ask(.openTrade, OpenTradeArg(text)) else { return }
                if let deal = slice.deal, me != nil {
                    // It opens once the note has been read.
                    if let note = slice.note { say(LinkNote(title: "The Trade Has Changed", text: note, deal: deal)) } else { build(deal) }
                } else {
                    say(LinkNote(title: "Can’t Open That Link", text: slice.note ?? "You have no team in that league."))
                }
            }
        }
        self.link = nil
    }

    private func say(_ note: LinkNote) { alone { self.linkNote = note } }

    // ---------- What is over the tabs ----------

    /// Takes down whatever is over the tabs, then opens this: iOS drops what is asked for while another is leaving. A trade
    /// being built is kept.
    private func alone(_ open: @escaping () -> Void) {
        guard hasTray || isBuilding || isAdding || reveal != nil else { return open() }
        next = open
        trail.close()
        (isBuilding, isAdding, reveal) = (false, false, nil)
    }
    /// What was up has left.
    func left() {
        let open = next
        next = nil
        open?()
    }

    // ---------- The Tuesday notification ----------

    /// Nil when it isn't wanted, or nothing is on its way.
    var notice: RevealNotice? {
        guard tellsReveal, let slice = league?.week?.slice, let settings = league?.own else { return nil }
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

    /// What they are to show: the week of the league that is open, as old as its newest score. An earlier season has nothing for
    /// them, and leaves what they have.
    var glance: GlanceStep? {
        guard let league, let asked = league.asked, asked.season == nil else { return nil }
        return GlanceStep(league: asked.place, glance: league.week.map { Glance($0.slice, at: max($0.at, league.scored ?? .distantPast)) })
    }
    /// Whose week the widgets have.
    @ObservationIgnored private var glanced: String?
    /// The last one written, or on its way.
    @ObservationIgnored private var writing: Task<Void, Never>?
    /// Redrawing them is free while the app is open.
    func setGlance() {
        guard let step = glance, let shared else { return }
        // Until another league has a week to show, or if it never opens, the last one's must not pass for it.
        if step.glance == nil, glanced == nil || glanced == step.league { return }
        glanced = step.glance == nil ? nil : step.league
        // One after another, so that an older one never lands last.
        let before = writing
        writing = Task.detached(priority: .utility) {
            await before?.value
            guard !Task.isCancelled else { return }
            if let glance = step.glance {
                do { try glance.write(in: shared) } catch { return AppLog.problem("The widgets weren't updated", error) }
            } else {
                Glance.clear(in: shared)
            }
            WidgetCenter.shared.reloadAllTimelines()
        }
    }

    // ---------- Trades side by side ----------

    /// This league's, in the order they were added.
    var compared: [DealArg] {
        guard let settings = league?.own else { return [] }
        return shelf.filter { $0.belongs(to: settings) }.map(\.deal)
    }
    func isCompared(_ deal: DealArg) -> Bool { compared.contains { $0.terms == deal.terms } }
    /// Puts a trade with the others, or takes it out.
    func compare(_ deal: DealArg) {
        guard let settings = league?.own else { return }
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
        (league, leagues, unread, picked, trail, whatIf) = (nil, SavedLeagues(), [], [:], Trail(), nil)
        (draft, discarded, shelf, tellsReveal, theme) = (nil, nil, [], false, .standard)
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

    var me: TeamRef? { league?.own?.team }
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
    let season: String
}

/// What the widgets are to show, and of which league. Nil in a league with no week yet.
struct GlanceStep: Equatable {
    let league: String
    let glance: Glance?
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
    private var ending: Task<Void, Never>?

    /// Eight seconds from now, however much of the last ones is left.
    func take() {
        if id == .invalid { id = UIApplication.shared.beginBackgroundTask(withName: "Save the league") { [weak self] in self?.end() } }
        ending?.cancel()
        ending = Task {
            if (try? await Task.sleep(for: .seconds(8))) != nil { end() }
        }
    }
    private func end() {
        guard id != .invalid else { return }
        UIApplication.shared.endBackgroundTask(id)
        id = .invalid
    }
}
