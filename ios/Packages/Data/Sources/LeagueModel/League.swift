import Client
import Engine
import Foundation
import Observation
import Slices

/// The league on screen. `open` draws Week from the last visit at once, then starts the engine on what was saved, reads what
/// is due again, and puts new figures in the old ones' place. Screens watch `week`, and ask for the rest again whenever
/// `round` moves:
///
///     .task(id: league.round) { roster = try? await league.ask(.roster) }
@MainActor @Observable
public final class League {
  public enum Stage: Equatable, Sendable {
    case closed
    /// Reading the league, and which part of it; nil at first.
    case opening(LoadStep?)
    case building
    case ready
    /// It didn't open, and why. `week` may still hold the last visit's.
    case failed(String)
  }

  public private(set) var stage = Stage.closed
  /// Which league, from `open` on.
  public private(set) var asked: LoadArg?
  /// Its name, teams and yours, once it is read.
  public private(set) var about: LoadedSlice?
  /// Nil only on a league's first visit, until it is built.
  public private(set) var week: Shown<WeekSlice>?
  /// Its choices: your leagues, the seasons, how it is priced. The last ones known, until it says otherwise, so while another
  /// league of yours opens they are still the last one's.
  public private(set) var settings: SettingsSlice?
  /// The same, but nil until they are this league's: for its number, its season and your team in it.
  public var own: SettingsSlice? { asked.map { Self.isSame($0, settled) } == true ? settings : nil }
  /// The league `settings` were read from.
  private var settled: LoadArg?
  /// Goes up whenever a screen could have something new to say.
  public private(set) var round = 0
  public private(set) var refreshing = false
  /// Why the last refresh failed, or that it couldn't read everything; what is on screen stands, as old as it says. Nil once one works.
  public private(set) var trouble: String?

  /// When the scores were last read since the league was opened. They come apart from the rest of it, whose age `week` has.
  public private(set) var scored: Date?
  /// Goes up with every round of live replies, scores among them or not.
  public private(set) var rounds = 0
  /// That they have stopped coming, apart from `trouble`: the rest of the league is as it should be.
  public private(set) var scoresTrouble: String?

  /// The app is on screen. Out of sight, nothing is read.
  public var inFront = false {
    didSet {
      guard inFront != oldValue else { return }
      if !inFront { pause() } else if failed, let asked { open(asked) } else { start() }
    }
  }

  /// What its screens said last, to draw in their first frame.
  @ObservationIgnored public let answers = Answers()

  @ObservationIgnored private let engine: any LeagueEngine
  @ObservationIgnored private let saved: SavedSlices
  @ObservationIgnored private let tidy: @Sendable () async -> Void
  @ObservationIgnored private let clock: any Clock<Duration>
  @ObservationIgnored private let now: @Sendable () -> Date

  /// Whether it asks for what tabs open on before they are.
  @ObservationIgnored private let looksAhead: Bool

  /// The scores, as they come; nil where there is nobody to ask for them.
  @ObservationIgnored private let live: LiveWeek?

  /// How often a league in front is read again, how soon after that has failed, and how long nothing has to have moved
  /// before it is saved.
  static let (every, again, quiet) = (Duration.seconds(600), Duration.seconds(60), Duration.seconds(4))

  /// Counts opens: work begun for another league lands nowhere.
  @ObservationIgnored private var turn = 0
  /// Read and built.
  @ObservationIgnored private var ready: Task<Void, any Error>?
  @ObservationIgnored private var launch: Task<Void, Never>?
  @ObservationIgnored private var beat: Task<Void, Never>?
  @ObservationIgnored private var watch: Task<Void, Never>?
  @ObservationIgnored private var reading: Task<Void, Never>?
  @ObservationIgnored private var saving: Task<Void, Never>?
  @ObservationIgnored private var ahead: Task<Void, Never>?
  /// A save left something out, which it can have once the app is out of sight.
  @ObservationIgnored private var owed = false
  /// When what the engine has was read, and whether that was since the league was opened.
  @ObservationIgnored private var asOf = (at: Date.distantPast, current: false)
  /// Weeks asked for, and the newest on screen.
  @ObservationIgnored private var weeks = (asked: 0, shown: 0)
  @ObservationIgnored private var tidied = false

  public init(
    engine: any LeagueEngine, saved: SavedSlices, get: LiveWeek.Get? = nil, tidy: @escaping @Sendable () async -> Void = {},
    looksAhead: Bool = false, clock: any Clock<Duration> = ContinuousClock(), now: @escaping @Sendable () -> Date = { Date() }
  ) {
    self.engine = engine
    self.saved = saved
    live = get.map { LiveWeek(engine: engine, get: $0, clock: clock, now: now) }
    self.tidy = tidy
    self.looksAhead = looksAhead
    self.clock = clock
    self.now = now
  }

  // ---------- Opening ----------

  /// Opens a league in place of the one that is. Does nothing for the one that already is, unless it failed.
  public func open(_ league: LoadArg) {
    if league == asked, !failed { return }
    for work in [launch, beat, watch, reading, saving, ahead] { work?.cancel() }
    ready?.cancel()
    (launch, beat, watch, reading, saving, ahead, owed) = (nil, nil, nil, nil, nil, nil, false)
    live?.forget()
    turn += 1
    if league != asked {
      about = nil
      answers.forget()
    }
    if let had = saved.read(.settings, of: league)?.slice { (settings, settled) = (had, league) } else if !Self.alike(asked, league) { (settings, settled) = (nil, nil) }
    asked = league
    week = saved.read(.week, of: league)
    (trouble, scored, scoresTrouble, refreshing, stage) = (nil, nil, nil, false, .opening(nil))
    let turn = turn
    let ready = Task { try await read(league, turn) }
    self.ready = ready
    if looksAhead { recall(league, turn) }
    launch = Task {
      guard (try? await ready.value) != nil, turn == self.turn else { return }
      // A first visit has nothing on screen. Any other keeps what it has until this week's stakes are in too.
      if week == nil { await show(turn) }
      await playSeason()
      await show(turn)
      guard turn == self.turn else { return }
      launch = nil
      start()
    }
  }
  /// The same manager's, whose leagues and seasons are the same ones.
  private static func alike(_ a: LoadArg?, _ b: LoadArg) -> Bool {
    a?.provider == b.provider && a?.username == b.username && (b.provider == .sleeper || a?.leagueId == b.leagueId)
  }

  /// One league in one season and the same you in it, however each is priced.
  private static func isSame(_ a: LoadArg, _ b: LoadArg?) -> Bool {
    a.provider == b?.provider && a.leagueId == b?.leagueId && a.season == b?.season && a.username == b?.username && a.teamId == b?.teamId
  }

  /// Shuts the league: whatever is under way lands nowhere, and nothing more is read or saved.
  public func close() {
    for work in [launch, beat, watch, reading, saving, ahead] { work?.cancel() }
    ready?.cancel()
    (launch, beat, watch, reading, saving, ahead, ready, owed) = (nil, nil, nil, nil, nil, nil, nil, false)
    answers.forget()
    turn += 1
    inFront = false
    (asked, about, week, settings, settled, trouble, scored, scoresTrouble, refreshing, stage) = (nil, nil, nil, nil, nil, nil, nil, nil, false, .closed)
  }
  /// Reads what every league has in common while one is being picked, so that the first to open waits only for its own;
  /// or all that one of them needs, for it to open at once. Whatever is open stays open.
  public func readAhead(_ league: LoadArg? = nil) async { try? await engine.readAhead(league) }
  /// A public ESPN league by its number, to pick a team in. Whatever is open stays open.
  public func findEspn(_ id: LeagueID) async throws -> EspnFound { try await engine.findEspn(id) }

  private var failed: Bool { if case .failed = stage { true } else { false } }

  /// Tries again, because somebody asked: to open, or to read the league however fresh it is.
  public func retry() async {
    if failed, let asked { open(asked) } else { await refresh(pulled: true) }
  }

  private func read(_ league: LoadArg, _ turn: Int) async throws {
    do {
      let about = try await engine.load(league) { step in
        Task { @MainActor in self.on(step, turn) }
      }
      try check(turn)
      (self.about, stage) = (about, .building)
      asOf = (about.at.date, false)
      try await engine.build()
      try check(turn)
      stage = .ready
    } catch {
      if turn == self.turn { stage = .failed(error.said(or: "Check your connection and try again.")) }
      throw error
    }
  }
  private func on(_ step: String, _ turn: Int) {
    if turn == self.turn, case .opening = stage, let step = LoadStep(rawValue: step) { stage = .opening(step) }
  }
  private func check(_ turn: Int) throws { if turn != self.turn { throw CancellationError() } }

  // ---------- Screens ----------

  /// What a screen shows now, once the league is built. Throws when it doesn't open, or another is opened meanwhile.
  public func ask<Arg, Slice>(_ screen: Screen<Arg, Slice>, _ arg: Arg) async throws -> Slice {
    let turn = try await built()
    let slice = try await engine.ask(screen, arg)
    try check(turn)
    return slice
  }
  /// The same, kept for `last`.
  public func ask<Slice>(_ screen: Screen<NoArg, Slice>) async throws -> Slice {
    _ = try await built()
    let asOf = asOf
    let slice = try await ask(screen, NoArg())
    if let asked { saved.write(slice, at: asOf.at, for: screen, of: asked) }
    return slice
  }
  /// What a screen last said, on this visit or the one before: to draw while `ask` waits.
  public func last<Slice>(_ screen: Screen<NoArg, Slice>) -> Shown<Slice>? { asked.flatMap { saved.read(screen, of: $0) } }

  /// Runs a job, giving where it stands whenever its screens are worth asking again (`JSEngine.run`).
  public func run(_ job: Job) async throws -> AsyncThrowingStream<JobSlice, any Error> {
    _ = try await built()
    return engine.run(job, slice: .milliseconds(8))
  }
  /// News on these players, for a tray: ask for it again after.
  public func readNews(_ players: [PlayerID]) async throws {
    _ = try await built()
    try await engine.readNews(players)
  }
  /// The plays of your matchup's games, for `.plays`, which asks again after. On `rounds`, so that each live round brings
  /// them up to date; never on `round`, which this moves.
  public func readPlays() async throws {
    let turn = try await built()
    try await engine.readPlays()
    try check(turn)
    round += 1
  }

  /// Every champion the league has had: read when asked for, and kept by nobody.
  public func champions() async throws -> ChampionsSlice {
    _ = try await built()
    return try await engine.champions()
  }

  public func setRead(_ read: ReadArg) async throws { try await say { try await $0.setRead(read) } }
  public func grade(_ grade: GradeArg) async throws { try await say { try await $0.grade(grade) } }
  public func sawReveal(week: Int) async throws { try await say { try await $0.sawReveal(week: week) } }
  private func say(_ words: (any LeagueEngine) async throws -> Void) async throws {
    let turn = try await built()
    try await words(engine)
    await show(turn)
  }

  private func built() async throws -> Int {
    guard let ready else { throw CancellationError() }
    let turn = turn
    try await ready.value
    try check(turn)
    return turn
  }

  /// Puts the week as the engine has it on screen, and tells the other screens to ask again. `turn` is the caller's:
  /// while another league is being read, the engine still has the one before open.
  private func show(_ turn: Int) async {
    guard turn == self.turn, let asked else { return }
    let asOf = asOf
    weeks.asked += 1
    let mine = weeks.asked
    do {
      let week = try await engine.ask(.week, NoArg())
      let widget = try await engine.ask(.widget, NoArg())
      let settings = try await engine.ask(.settings, NoArg())
      // One asked for later may have come first.
      guard turn == self.turn, mine > weeks.shown else { return }
      weeks.shown = mine
      self.week = Shown(week, at: asOf.at, current: asOf.current)
      (self.settings, settled) = (settings, asked)
      round += 1
      saved.write(week, at: asOf.at, for: .week, of: asked)
      saved.write(widget, at: asOf.at, for: .widget, of: asked)
      saved.write(settings, at: asOf.at, for: .settings, of: asked)
      saveSoon()
    } catch {
      if turn == self.turn { trouble = error.said(or: "Your league couldn’t be updated.") }
    }
  }

  /// This week's stakes and everyone's odds, which come with a saved build and take a moment for a new one. Without them the
  /// week stands all the same.
  private func playSeason() async {
    do { for try await _ in engine.run(.season, slice: .milliseconds(8)) {} } catch { AppLog.problem("The season wasn't played out", error) }
  }

  // ---------- Ahead of the finger ----------

  /// What the other tabs said on the last visit, for one opened before the engine is up.
  private func recall(_ league: LoadArg, _ turn: Int) {
    Task { [saved] in
      @MainActor func old<Slice>(_ screen: Screen<NoArg, Slice>) async -> Slice? { await Self.read(screen, of: league, in: saved) }
      @MainActor func expect<Slice: Sendable>(_ slice: Slice?) { if let slice, turn == self.turn { answers.expect(slice, old: true) } }
      expect(await old(.lineup) ?? nil)
      expect(await old(.power))
      expect(await old(.waivers))
      expect(await old(.roster) ?? nil)
      expect(await old(.bracket).flatMap(Self.drawn))
    }
  }
  @concurrent private nonisolated static func read<Slice>(_ screen: Screen<NoArg, Slice>, of league: LoadArg, in saved: SavedSlices) async -> Slice? {
    saved.read(screen, of: league)?.slice
  }
  /// One with nothing in it is a page of its own.
  private static func drawn(_ bracket: BracketSlice) -> BracketSlice? { bracket.winners == nil && bracket.losers == nil ? nil : bracket }

  /// Asks for what the other tabs open on, one at a time so that a finger never waits for more than one of them, and then has
  /// the trades searched for. The lists are asked for only so that the engine has worked out what they rest on.
  private func lookAhead() {
    guard looksAhead, inFront, stage == .ready else { return }
    ahead?.cancel()
    let turn = turn
    ahead = Task(priority: .utility) {
      @MainActor func expect<Slice: Sendable>(_ slice: Slice?) { if let slice, turn == self.turn { answers.expect(slice) } }
      do {
        expect(try await ask(.lineup))
        expect(try await ask(.power))
        expect(try await ask(.waivers))
        expect(try await ask(.roster))
        expect(Self.drawn(try await ask(.bracket)))
        _ = try await ask(.standings)
        _ = try await ask(.race)
        // Not over a league about to be read again, which may start the search over.
        await reading?.value
        try Task.checkCancellation()
        _ = try await ask(.players, PlayersArg(limit: 60))
        _ = try await ask(.freeAgents, FreeAgentsArg(limit: 60))
        for try await _ in try await run(.trades) {}
      } catch {
        // Each is asked for again by its own screen, which says what is wrong.
      }
    }
  }

  // ---------- Keeping up ----------

  /// Reads what is due again. One at a time: whoever asks while it is being read waits for the same. `pulled` reads the rosters,
  /// scores and moves whether they are due or not, after whatever is under way, which may have left them.
  public func refresh(pulled: Bool = false) async {
    if pulled { await reading?.value }
    guard stage == .ready else { return }
    if reading == nil {
      let turn = turn
      refreshing = true
      reading = Task {
        let isNew = await readAgain(turn, pulled)
        guard turn == self.turn else { return }
        (reading, refreshing) = (nil, false)
        if isNew { lookAhead() }
      }
    }
    await reading?.value
  }

  /// Whether the model was built again, and what was worked out from the last one is gone.
  private func readAgain(_ turn: Int, _ pulled: Bool) async -> Bool {
    var isNew = false
    do {
      let read = try await engine.refresh(pulled: pulled)
      if read.change == .model {
        guard turn == self.turn else { return false }
        try await engine.build()
        guard turn == self.turn else { return false }
        isNew = true
        await playSeason()
      }
      // It may be another week, or the scores may be waiting out a failure.
      if turn == self.turn, watch != nil, isNew || pulled { watchScores() }
      guard turn == self.turn else { return isNew }
      if let old = read.unread {
        // As old as what is missing, though the rest is newer.
        (asOf.at, trouble) = (old.date, "Some of your league couldn’t be loaded.")
      } else {
        (asOf, trouble) = ((read.at?.date ?? now(), true), nil)
      }
      await show(turn)
      guard turn == self.turn else { return isNew }
      try await engine.extras()
      await show(turn)
    } catch {
      AppLog.problem("The league wasn't read again", error)
      if turn == self.turn { trouble = error.said(or: "Your league couldn’t be updated.") }
    }
    return isNew
  }

  private func start() {
    guard inFront, stage == .ready, launch == nil, beat == nil else { return }
    if ahead == nil { lookAhead() }
    watchScores()
    beat = Task { [weak self, clock] in
      while !Task.isCancelled {
        await self?.refresh()
        guard let wait = self.map({ $0.trouble == nil ? Self.every : Self.again }), (try? await clock.sleep(for: wait)) != nil else { return }
      }
    }
  }
  private func watchScores() {
    guard let live else { return }
    watch?.cancel()
    let turn = turn
    watch = Task { [weak self] in
      await live.run { scores in
        guard let self, turn == self.turn else { return }
        self.rounds += 1
        if scores { (self.scored, self.scoresTrouble) = (self.now(), nil) }
        await self.show(turn)
      } stuck: {
        if let self, turn == self.turn { self.scoresTrouble = "Scores couldn’t be updated." }
      }
    }
  }
  private func pause() {
    beat?.cancel()
    watch?.cancel()
    ahead?.cancel()
    (beat, watch, ahead) = (nil, nil, nil)
    // iOS gives an app moments from here.
    if saving != nil || owed { save() }
  }

  /// Keeps the league for the next launch once nothing has moved for a bit.
  private func saveSoon() {
    guard inFront else { return save() }
    saving?.cancel()
    saving = Task { [clock] in
      guard (try? await clock.sleep(for: Self.quiet)) != nil else { return }
      save()
    }
  }
  private func save() {
    guard asked != nil else { return }
    saving?.cancel()
    (saving, owed) = (nil, false)
    let (turn, quick) = (turn, inFront)
    let first = !tidied
    tidied = true
    Task { [engine, tidy] in
      // Nothing is lost but time: the next launch reads the replies again.
      do {
        if try await engine.save(quick: quick), turn == self.turn {
          owed = true
          // It went out of sight meanwhile.
          if !inFront { save() }
        }
      } catch {
        AppLog.problem("The league wasn't saved", error)
      }
      if first { await tidy() }
    }
  }
}

#if canImport(JavaScriptCore)
extension League {
  /// The app's: everything it keeps is in `home`.
  public convenience init(in home: Home, report: @escaping @Sendable (ScriptError) -> Void = { AppLog.problem("The engine threw where nobody was waiting", $0) }) {
    let folder = home.folder
    let client = Client(folder: folder.appending(path: "http"))
    let host = EngineHost(kept: home.kept, files: FileStore.areas(in: folder.appending(path: "engine")), fetch: client.fetch, report: report)
    self.init(engine: JSEngine(host), saved: SavedSlices(folder.appending(path: "slices")), get: { try await client.get($0) }, tidy: { await client.tidy() }, looksAhead: true)
  }
}
#endif
