#if canImport(JavaScriptCore)
import Foundation
import Slices

/// The league's model: engine.js in JavaScriptCore on a thread of its own, with the season kernel in Swift under it. One
/// league is open at a time. `load`, then `build`, then `ask` any screen; `run` a job for what takes longer.
///
/// Calls take turns. A build holds the rest up for as long as it takes, a job for no more than a slice at a time, and a load
/// for no longer than its own work between replies. Anything JavaScript throws arrives as a `ScriptError`.
public actor JSEngine {
  /// Where the machine lives: made, used and let go on the engine's thread.
  private final class Seat: @unchecked Sendable {
    var machine: Machine?
  }
  /// A job under way: how many wait on it, how it stands, and how often it has had more to show.
  private struct Running {
    var now: JobSlice
    var watchers = 0
    var landed = 0
  }

  private let thread = EngineThread()
  private let seat = Seat()
  private let host: EngineHost
  private let before: String?
  private var running: [JobID: Running] = [:]

  public nonisolated var unownedExecutor: UnownedSerialExecutor { thread.asUnownedSerialExecutor() }

  public init(_ host: EngineHost) { self.init(host, before: nil) }

  /// `before` is a script to run ahead of everything, for a test to set the clock.
  package init(_ host: EngineHost, before: String?) {
    self.host = host
    self.before = before
  }

  deinit {
    thread.end { [seat] in seat.machine = nil }
  }

  // ---------- A league ----------

  /// Reads the script, which takes a moment. The first call does it if this hasn't.
  public func open() throws { _ = try opened() }

  /// Reads a league, saying which part it is on as it goes (`LoadStep`). The one on screen stays until `build`.
  public func load(_ league: LoadArg, progress: (@Sendable (String) -> Void)? = nil) async throws -> LoadedSlice {
    try Self.read(await later("load", [.text(Self.json(league))], progress: progress))
  }

  /// Reads what every league has in common, before one is picked, or all that this one needs, so that it opens at once. Whatever
  /// league is open stays open. What fails is read again by `load`.
  public func readAhead(_ league: LoadArg?) async throws { _ = try await later("readAhead", league.map { [.text(try Self.json($0))] } ?? []) }

  /// A public ESPN league by its number. Whatever league is open stays open.
  public func findEspn(_ id: LeagueID) async throws -> EspnFound { try Self.read(await later("findEspn", [.text(id.rawValue)])) }

  /// Builds the model on the league last loaded and puts it on screen. The slow part.
  public func build() throws { try opened().call("build") }

  /// Reads what is due again: nothing moved, some figures did (ask your screens again), or the model has to be built again; and
  /// what couldn't be read. `pulled` is for when somebody asked: the rosters, scores and moves are read however fresh they are.
  public func refresh(pulled: Bool = false) async throws -> RefreshSlice {
    try Self.read(await later(pulled ? "refreshNow" : "refresh"))
  }

  /// Keeps the league and its build in the host's files, for the next `load` to open on. For a quiet moment.
  /// `quick` is for while the app is in use: a league that has moved on since it was built isn't built again for it, which would
  /// hold every screen up. True when that was left, for one that isn't quick.
  @discardableResult
  public func save(quick: Bool = false) async throws -> Bool { try await later(quick ? "saveQuick" : "save") == "later" }

  /// The coming week's projected stat lines, and news on your players.
  public func extras() async throws { _ = try await later("extras") }

  /// News on these players, for a tray.
  public func readNews(_ players: [PlayerID]) async throws { _ = try await later("readNews", [.text(Self.json(players))]) }

  /// The plays of the games your matchup's starters have begun, for `.plays`. What it has is asked for again only when due.
  public func readPlays() async throws { _ = try await later("readPlays") }

  /// The league's champions, from every season Sleeper still links to this one.
  public func champions() async throws -> ChampionsSlice { try Self.read(await later("champions")) }

  /// Takes in a round of live replies, each as it was sent and empty for one that failed; answers when to ask again.
  public func live(_ replies: LiveArg) throws -> PollSlice {
    let text = { (reply: Data?) in Script.Value.text(String(decoding: reply ?? Data(), as: UTF8.self)) }
    return try Self.read(
      opened().ask("live", .text(Self.json(replies)), text(replies.board), text(replies.schedule), text(replies.stats), text(replies.matchups)))
  }
  public func poll() throws -> PollSlice { try Self.read(opened().ask("poll")) }

  // ---------- Screens ----------

  /// What a screen shows now. Nil from a screen that can have nothing to show.
  @concurrent
  public nonisolated func ask<Arg, Slice>(_ screen: Screen<Arg, Slice>, _ arg: Arg) async throws -> Slice {
    try Self.read(await answer(screen.name, Self.json(arg)))
  }
  @concurrent
  public nonisolated func ask<Slice>(_ screen: Screen<NoArg, Slice>) async throws -> Slice { try await ask(screen, NoArg()) }

  private func answer(_ screen: ScreenName, _ arg: String) throws -> String {
    try opened().ask("ask", .text(screen.rawValue), .text(arg))
  }

  // ---------- What you say ----------

  public func setRead(_ read: ReadArg) throws { try opened().call("setRead", .text(Self.json(read))) }
  public func grade(_ grade: GradeArg) throws { try opened().call("grade", .text(Self.json(grade))) }
  /// A week's reveal has been watched.
  public func sawReveal(week: Int) throws { try opened().call("sawReveal", .number(Double(week))) }
  /// Forgets your reads and grades, and which reveals you have seen, in every league.
  public func forget() throws { try opened().call("forget") }

  // ---------- Jobs ----------

  /// Runs a job a slice at a time, letting whatever else is waiting go between them. Gives where it stands each time it has
  /// more to show, when its screens are worth asking again, and once at the end: done, or cancelled because its league has
  /// been built again. Asked for twice at once, it runs once. It stops when nobody is left waiting for it.
  public nonisolated func run(_ job: Job, slice: Duration = .milliseconds(8)) -> AsyncThrowingStream<JobSlice, any Error> {
    AsyncThrowingStream { out in
      let work = Task {
        do {
          try await follow(job, slice) { out.yield($0) }
          out.finish()
        } catch {
          out.finish(throwing: error)
        }
      }
      out.onTermination = { _ in work.cancel() }
    }
  }

  private nonisolated func follow(_ job: Job, _ slice: Duration, _ show: @Sendable (JobSlice) -> Void) async throws {
    var at = try await join(job)
    let id = at.now.id
    var seen = 0
    do {
      while at.now.state == .running, !Task.isCancelled {
        at = try await step(id, for: slice)
        guard at.now.state != .running || at.landed > seen else { continue }
        var now = at.now
        now.changed = at.landed > seen
        seen = at.landed
        show(now)
      }
    } catch {
      await leave(id)
      throw error
    }
    await leave(id)
    if at.now.state == .failed { throw ScriptError(at.now.error ?? "The job failed.") }
  }

  private func join(_ job: Job) throws -> Running {
    let now: JobSlice = try Self.read(opened().ask("start", .text(job.kind.rawValue), .text(Self.json(job.arg))))
    var joined = running[now.id] ?? Running(now: now)
    joined.watchers += 1
    running[now.id] = joined
    return joined
  }

  private func step(_ id: JobID, for slice: Duration) throws -> Running {
    guard var job = running[id] else { throw CancellationError() }
    // Someone else's step may have been its last.
    guard job.now.state == .running else { return job }
    job.now = try Self.read(opened().ask("step", .text(id.rawValue), .number(slice / .milliseconds(1))))
    if job.now.changed { job.landed += 1 }
    running[id] = job
    return job
  }

  private func leave(_ id: JobID) {
    guard var job = running[id] else { return }
    job.watchers -= 1
    running[id] = job.watchers > 0 ? job : nil
    if job.watchers == 0, job.now.state == .running { _ = try? opened().call("cancel", .text(id.rawValue)) }
  }

  // ---------- The machine ----------

  private func opened() throws -> Machine {
    if let machine = seat.machine { return machine }
    let machine = try Machine(host, for: self, before: before)
    seat.machine = machine
    return machine
  }

  private func later(_ name: String, _ arguments: [Script.Value] = [], progress: (@Sendable (String) -> Void)? = nil) async throws -> String {
    let machine = try opened()
    return try await withCheckedThrowingContinuation { machine.begin(name, arguments, progress: progress, answer: $0) }
  }

  /// What a request or a timer came to. Nobody waits on these, so what they throw is reported.
  func replied(_ id: Int, _ reply: FetchReply) { reporting { try $0.replied(id, reply) } }
  func refused(_ id: Int, _ why: String) { reporting { try $0.refused(id, why) } }
  func fire(_ id: Int) { reporting { try $0.fire(id) } }

  private func reporting(_ work: (Machine) throws -> Void) {
    guard let machine = seat.machine else { return }
    do {
      try work(machine)
    } catch {
      host.report(error as? ScriptError ?? ScriptError("\(error)"))
    }
  }

  /// Runs a script beside the engine; for tests.
  package func evaluate(_ source: String) throws -> String { try opened().evaluate(source) }

  private static func json(_ value: some Encodable) throws -> String { String(decoding: try JSONEncoder().encode(value), as: UTF8.self) }
  private static func read<T: Decodable>(_ json: String, as type: T.Type = T.self) throws -> T {
    try JSONDecoder().decode(type, from: Data(json.utf8))
  }
}
#endif
