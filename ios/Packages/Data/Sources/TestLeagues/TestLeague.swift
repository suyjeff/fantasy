#if canImport(JavaScriptCore)
import Engine
import Foundation
import Golden
import LeagueModel
import Slices

/// A golden league as the app opens a real one: its recording is the network, and its clock stands at its own day.
/// `live13` is wk13 with its Sunday's games on, and `names13` that with the names people really give things.
public enum TestLeague {
  /// Something to stay at, for a look at what the app says there.
  public enum State: String, Sendable {
    /// The last visit's week, three hours on, with the league still being read. Open it once without this first.
    case saved
    /// A first visit, with nothing on screen yet.
    case loading
    case failed
    /// It opened, and reading it again didn't work.
    case trouble
  }
  public static var names: [String] { (Recordings.all.leagues.keys + ["live13", "names13"]).sorted() }

  /// The league, what to open it with, and what time it is there; nil for a name that isn't one.
  @MainActor public static func open(_ name: String, state: State? = nil) -> (league: League, arg: LoadArg, now: @Sendable () -> Date)? {
    let named = name == "names13", live = named || name == "live13"
    let from = live ? "wk13" : name
    guard let recorded = Recordings.all.leagues[from] else { return nil }
    let day = Timestamp(milliseconds: live ? Recordings.all.live.at : recorded.at).date
    let folder = URL.cachesDirectory.appending(path: "test-league-\(name)")
    if state != .saved { try? FileManager.default.removeItem(at: folder) }
    let now: @Sendable () -> Date = { state == .saved ? day.addingTimeInterval(3 * 3600) : day }
    let league = League(
      engine: TestEngine(engine: named ? Recordings.engine(on: from, edit: Names.put) : Recordings.engine(on: from), live: live, state: state), saved: SavedSlices(folder),
      get: live ? { @Sendable url in reply(url) } : nil, looksAhead: state == nil, now: now)
    return (league, Recordings.arg(from), now)
  }

  private static func reply(_ url: URL) -> FetchReply {
    let live = Recordings.all.live
    let path = url.path()
    let body = url.host()?.hasSuffix("espn.com") == true ? live.board
      : path.contains("/schedule/") ? live.schedule : path.contains("/stats/") ? live.stats : live.matchups
    return FetchReply(status: 200, body: Data(body.utf8))
  }
}

/// The real engine, but for what a recording can't answer: what is due again, news, and saving.
private struct TestEngine: LeagueEngine {
  let engine: JSEngine
  let live: Bool
  let state: TestLeague.State?

  func load(_ league: LoadArg, progress: (@Sendable (String) -> Void)?) async throws -> LoadedSlice {
    switch state {
    case .saved, .loading:
      progress?("league")
      try await Task.sleep(for: .seconds(3600))
    case .failed: throw ScriptError("Sleeper didn’t answer.")
    case .trouble, nil: break
    }
    return try await engine.load(league, progress: progress)
  }
  func build() async throws {
    try await engine.build()
    if live {
      try await Recordings.set(engine, to: Recordings.all.live.at)
      _ = try await engine.live(Recordings.all.live.arg)
    }
  }
  private static let titles = #"""
    {"titles":[{"season":"2025","champion":{"name":"Dot Grid","avatar":null,"seed":3,"points":{"n":131.2,"text":"131.2"},"team":{"id":"8","name":"Dot Grid","owner":"Manager 9","avatar":null,"mine":false}},"runnerUp":{"name":"Mono Labels","avatar":null,"seed":1,"points":{"n":118.6,"text":"118.6"},"team":null},"won":2},{"season":"2024","champion":{"name":"Dot Grid","avatar":null,"seed":2,"points":{"n":144.0,"text":"144.0"},"team":{"id":"8","name":"Dot Grid","owner":"Manager 9","avatar":null,"mine":false}},"runnerUp":{"name":"Dense Tables","avatar":null,"seed":5,"points":{"n":120.9,"text":"120.9"},"team":{"id":"4","name":"Dense Tables","owner":"Manager 5","avatar":null,"mine":true}},"won":2}],"seeds":[{"seed":1,"won":0,"lost":1},{"seed":2,"won":1,"lost":0},{"seed":3,"won":1,"lost":0},{"seed":5,"won":0,"lost":1}],"missed":null}
    """#
  func readAhead(_ league: LoadArg?) async throws { try await engine.readAhead(league) }
  func findEspn(_ id: LeagueID) async throws -> EspnFound { try await engine.findEspn(id) }
  func refresh(pulled: Bool) async throws -> RefreshSlice {
    if state == .trouble { throw ScriptError("Sleeper didn’t answer.") }
    return RefreshSlice(change: .none, unread: nil)
  }
  func extras() async throws { try await engine.extras() }
  func readNews(_ players: [PlayerID]) async throws {}
  func readPlays() async throws { try await engine.readPlays() }
  /// The recordings have no seasons before theirs, so these two are made up.
  func champions() async throws -> ChampionsSlice { try JSONDecoder().decode(ChampionsSlice.self, from: Data(Self.titles.utf8)) }
  func save(quick: Bool) async throws -> Bool { false }
  func ask<Arg, Slice>(_ screen: Screen<Arg, Slice>, _ arg: Arg) async throws -> Slice { try await engine.ask(screen, arg) }
  func run(_ job: Job, slice: Duration) -> AsyncThrowingStream<JobSlice, any Error> { engine.run(job, slice: slice) }
  func setRead(_ read: ReadArg) async throws { try await engine.setRead(read) }
  func grade(_ grade: GradeArg) async throws { try await engine.grade(grade) }
  func sawReveal(week: Int) async throws { try await engine.sawReveal(week: week) }
  func live(_ replies: LiveArg) async throws -> PollSlice { try await engine.live(replies) }
  func poll() async throws -> PollSlice { try await engine.poll() }
}
#endif
