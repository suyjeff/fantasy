import Engine
import Foundation
import Golden
import Slices
import Synchronization
@testable import LeagueModel

/// A clock that moves when told to.
final class HandClock: Clock {
  struct Instant: InstantProtocol {
    var offset: Duration
    func advanced(by duration: Duration) -> Self { Self(offset: offset + duration) }
    func duration(to other: Self) -> Duration { other.offset - offset }
    static func < (a: Self, b: Self) -> Bool { a.offset < b.offset }
  }
  private struct State {
    var now = Instant(offset: .zero)
    var count = 0
    var sleepers: [Int: (until: Instant, wake: CheckedContinuation<Void, any Error>)] = [:]
  }
  private let state = Mutex(State())
  let start: Date

  init(_ start: Date = Date(timeIntervalSince1970: 1_796_000_000)) { self.start = start }
  var now: Instant { state.withLock { $0.now } }
  var minimumResolution: Duration { .zero }
  var date: Date { start.addingTimeInterval(now.offset / .seconds(1)) }
  /// How long each sleeper has left.
  var waits: [Duration] { state.withLock { s in s.sleepers.values.map { s.now.duration(to: $0.until) }.sorted() } }

  func sleep(until deadline: Instant, tolerance: Duration?) async throws {
    let id = state.withLock {
      $0.count += 1
      return $0.count
    }
    try await withTaskCancellationHandler {
      try await withCheckedThrowingContinuation { wake in
        let now: Result<Void, any Error>? = state.withLock {
          if Task.isCancelled { return .failure(CancellationError()) }
          if deadline <= $0.now { return .success(()) }
          $0.sleepers[id] = (deadline, wake)
          return nil
        }
        if let now { wake.resume(with: now) }
      }
    } onCancel: {
      state.withLock { $0.sleepers.removeValue(forKey: id) }?.wake.resume(throwing: CancellationError())
    }
  }

  func advance(by duration: Duration) {
    let due = state.withLock { s in
      s.now = s.now.advanced(by: duration)
      let due = s.sleepers.filter { $0.value.until <= s.now }
      for id in due.keys { s.sleepers[id] = nil }
      return due.values.sorted { $0.until < $1.until }.map(\.wake)
    }
    for wake in due { wake.resume() }
  }
}

/// The engine's part, said by ios/Fixtures: what it is asked for in order, and what goes wrong when a test says so.
actor StandIn: LeagueEngine {
  struct Broken: LocalizedError { var errorDescription: String? { "No network." } }
  let name: String
  private(set) var calls: [String] = []
  var changes: [RefreshSlice] = []
  var broken: Set<String> = []
  /// What `poll` says, and each round after it, until there are no more: then the last again.
  var polls = [PollSlice(poll: false, wake: nil, settled: false, from: nil)]
  private(set) var rounds: [LiveArg] = []
  /// Calls that wait until `go`, by name.
  private var held: [String: [CheckedContinuation<Void, Never>]] = [:]

  init(_ name: String = "wk13") { self.name = name }

  func fix() { broken = [] }
  func fail(_ call: String) { broken.insert(call) }
  func next(_ change: RefreshSlice.Change, unread: Date? = nil, at: Date? = nil) { changes.append(RefreshSlice(change: change, unread: unread.map { Timestamp($0) }, at: at.map { Timestamp($0) })) }
  func hold(_ call: String = "load") { held[call] = [] }
  func go() {
    for wait in held.values.joined() { wait.resume() }
    held = [:]
  }
  func say(_ polls: PollSlice...) { self.polls = polls }
  func forget() { calls = [] }

  private func called(_ call: String) throws {
    calls.append(call)
    if broken.contains(call) { throw Broken() }
  }

  private func waited(_ call: String) async throws {
    try called(call)
    if held[call] != nil { await withCheckedContinuation { held[call]!.append($0) } }
  }

  func load(_ league: LoadArg, progress: (@Sendable (String) -> Void)?) async throws -> LoadedSlice {
    try called("load")
    progress?("league")
    if held["load"] != nil { await withCheckedContinuation { held["load"]!.append($0) } }
    let id = league.leagueId?.rawValue ?? ""
    let json = #"{"leagueId":"\#(id)","league":"L","season":"2026","week":13,"teams":[],"me":null,"warnings":[],"at":1795990000000,"saved":true}"#
    return try JSONDecoder().decode(LoadedSlice.self, from: Data(json.utf8))
  }
  func readAhead(_ league: LoadArg?) throws { try called("readAhead") }
  func findEspn(_ id: LeagueID) throws -> EspnFound {
    try called("findEspn")
    return try JSONDecoder().decode(EspnFound.self, from: Data(#"{"id":"\#(id)","league":"L","season":"2026","renews":null,"teams":[{"id":"1","name":"T","owner":"O","logo":null}]}"#.utf8))
  }
  func build() throws { try called("build") }
  func refresh(pulled: Bool) async throws -> RefreshSlice {
    try await waited(pulled ? "refreshNow" : "refresh")
    return changes.isEmpty ? RefreshSlice(change: .none, unread: nil) : changes.removeFirst()
  }
  func extras() throws { try called("extras") }
  func readNews(_ players: [PlayerID]) throws { try called("readNews") }
  func readPlays() async throws { try await waited("readPlays") }
  func champions() throws -> ChampionsSlice {
    try called("champions")
    return try JSONDecoder().decode(ChampionsSlice.self, from: Data(#"{"titles":[],"seeds":[],"missed":null}"#.utf8))
  }
  /// Whether a quick save leaves something out.
  var leavesOut = false
  /// How many saves weren't quick.
  private(set) var wholes = 0
  func leaveOut() { leavesOut = true }
  func save(quick: Bool) throws -> Bool {
    try called("save")
    if !quick { wholes += 1 }
    return quick && leavesOut
  }
  func ask<Arg, Slice>(_ screen: Screen<Arg, Slice>, _ arg: Arg) throws -> Slice {
    // Asked with every week, as the widget's slice is.
    if screen.name != .settings { try called(screen.name.rawValue) }
    return try JSONDecoder().decode(Slice.self, from: Golden.cases(name, screen.name.rawValue)[0].out.data())
  }
  nonisolated func run(_ job: Job, slice: Duration) -> AsyncThrowingStream<JobSlice, any Error> {
    AsyncThrowingStream { out in
      Task {
        do { try await waited(job.kind.rawValue) } catch { return out.finish(throwing: error) }
        out.finish()
      }
    }
  }
  func poll() -> PollSlice { polls[0] }
  func live(_ replies: LiveArg) throws -> PollSlice {
    rounds.append(replies)
    try called("live")
    if polls.count > 1 { polls.removeFirst() }
    return polls[0]
  }
  func setRead(_ read: ReadArg) async throws { try await waited("setRead") }
  func grade(_ grade: GradeArg) throws { try called("grade") }
  func sawReveal(week: Int) throws { try called("sawReveal") }
}

/// Waits for something another task is about to do.
@MainActor func soon(_ happened: () async -> Bool) async -> Bool {
  for _ in 0..<2000 {
    if await happened() { return true }
    try? await Task.sleep(for: .milliseconds(5))
  }
  return false
}
/// A folder of a test's own, gone when it ends.
@MainActor func withFolder(_ use: @MainActor (URL) async throws -> Void) async throws {
  let url = FileManager.default.temporaryDirectory.appending(path: "league-\(UUID().uuidString)")
  defer { try? FileManager.default.removeItem(at: url) }
  try await use(url)
}
