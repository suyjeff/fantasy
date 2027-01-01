import Engine
import Foundation
import Slices
import Synchronization
import Testing
@testable import LeagueModel

/// The four servers: what each says, and everything they were asked.
final class Servers: Sendable {
  private struct State {
    var asked: [String] = []
    var says: [String: FetchReply] = [:]
    var held = false
  }
  private let state = Mutex(State())
  var asked: [String] { state.withLock { $0.asked } }
  func say(_ name: String, _ body: String, status: Int = 200) {
    state.withLock { $0.says[name] = FetchReply(status: status, body: Data(body.utf8)) }
  }
  func hold(_ held: Bool = true) { state.withLock { $0.held = held } }
  func get(_ url: URL) async throws -> FetchReply {
    let name = url.lastPathComponent
    state.withLock { $0.asked.append(name) }
    while state.withLock({ $0.held }) { try await Task.sleep(for: .milliseconds(1)) }
    guard let says = state.withLock({ $0.says[name] }) else { throw URLError(.notConnectedToInternet) }
    return says
  }
  static let from = LiveFrom(
    league: "1", week: 13, board: at("board"), schedule: at("schedule"), stats: at("stats"), matchups: at("matchups"), every: 60_000, gap: 30_000)
  private static func at(_ name: String) -> URL { URL(string: "https://test/\(name)")! }
}

@MainActor @Suite struct LiveWeeks {
  let engine = StandIn()
  let clock = HandClock()
  let servers = Servers()
  func watch(_ landed: @escaping @MainActor (_ scores: Bool) -> Void = { _ in }, stuck: @escaping @MainActor () -> Void = {}) -> (LiveWeek, Task<Void, Never>) {
    let live = LiveWeek(engine: engine, get: servers.get, clock: clock, now: { [clock] in clock.date })
    return (live, Task { await live.run(landed: { landed($0) }, stuck: stuck) })
  }
  func on(_ poll: Bool = true, wake: Double? = nil, from: LiveFrom? = Servers.from) -> PollSlice {
    PollSlice(poll: poll, wake: wake.map { Timestamp(clock.start.addingTimeInterval($0)) }, from: from)
  }

  @Test("Scores the engine couldn't read are none, and a few rounds of them are said") func unread() async throws {
    for name in ["board", "schedule", "stats", "matchups"] { servers.say(name, "{}") }
    var broken = on()
    broken.unread = true
    await engine.say(broken)
    var (scores, stuck) = ([Bool](), 0)
    let (_, task) = watch({ scores.append($0) }, stuck: { stuck += 1 })
    defer { task.cancel() }
    for round in 1...LiveWeek.patience {
      #expect(await soon { scores.count == round && clock.waits.count == 1 })
      #expect(stuck == (round == LiveWeek.patience ? 1 : 0))
      clock.advance(by: .seconds(60))
    }
    #expect(scores.allSatisfy { !$0 })
  }

  @Test("A round a minute while games are on, then asleep until it is woken") func pace() async throws {
    for name in ["board", "schedule", "stats", "matchups"] { servers.say(name, #"{"is":"\#(name)"}"#) }
    await engine.say(on(), on(), on(false, wake: 7200))
    var landed = 0
    let (_, task) = watch { _ in landed += 1 }
    defer { task.cancel() }
    #expect(await soon { clock.waits == [.seconds(60)] })
    #expect(servers.asked.sorted() == ["board", "matchups", "schedule", "stats"] && landed == 1)
    let first = try #require(await engine.rounds.first)
    #expect(first.league == "1" && first.week == 13 && first.at == Timestamp(clock.date))
    #expect(first.stats.map { String(decoding: $0, as: UTF8.self) } == #"{"is":"stats"}"#)

    clock.advance(by: .seconds(60))
    // Nothing is on: an hour at most, though it asks to be woken in two.
    #expect(await soon { clock.waits == [.seconds(3600)] })
    #expect(landed == 2)
    clock.advance(by: .seconds(3600))
    #expect(await soon { clock.waits == [.seconds(3540.5)] })
    #expect(servers.asked.count == 8)
    clock.advance(by: .seconds(3540.5))
    #expect(await soon { landed == 3 })
    #expect(servers.asked.count == 12)
  }

  @Test("One that fails, or isn't JSON, is nil and the rest go in") func failures() async throws {
    servers.say("board", "<html>", status: 200)
    servers.say("schedule", "[]", status: 500)
    servers.say("stats", "null")
    servers.say("matchups", "[1]")
    await engine.say(on())
    var landed = 0
    let (_, task) = watch { _ in landed += 1 }
    defer { task.cancel() }
    #expect(await soon { clock.waits.count == 1 })
    let round = try #require(await engine.rounds.first)
    #expect(round.board == nil && round.schedule == nil && round.stats == nil && round.matchups == Data("[1]".utf8))
    #expect(landed == 1)
  }

  @Test("The board alone brings no scores, and it says so once when none have come for three rounds") func stuck() async throws {
    servers.say("board", "{}")
    await engine.say(on())
    var (scores, stuck): ([Bool], Int) = ([], 0)
    let (_, task) = watch({ scores.append($0) }, stuck: { stuck += 1 })
    defer { task.cancel() }
    for round in 1...4 {
      #expect(await soon { scores.count == round && clock.waits.count == 1 })
      #expect(stuck == (round < 3 ? 0 : 1))
      if round == 4 { servers.say("stats", "{}") }
      clock.advance(by: .seconds(60))
    }
    #expect(await soon { scores == [false, false, false, false, true] })
  }

  @Test("After a round with no scores, trying again asks at once") func again() async throws {
    servers.say("board", "{}")
    await engine.say(on())
    let live = LiveWeek(engine: engine, get: servers.get, clock: clock, now: { [clock] in clock.date })
    for round in 1...2 {
      let task = Task { await live.run { _ in } }
      #expect(await soon { clock.waits.count == 1 })
      #expect(servers.asked.count == round * 4)
      task.cancel()
      await task.value
      clock.advance(by: .seconds(5))
    }
  }

  @Test("With no network there is nothing to say, and it tries again in a minute though no game is on") func offline() async throws {
    await engine.say(on(false))
    var landed = 0
    let (_, task) = watch { _ in landed += 1 }
    defer { task.cancel() }
    #expect(await soon { clock.waits == [.seconds(60)] })
    #expect(await engine.rounds.isEmpty && landed == 0)
    clock.advance(by: .seconds(60))
    #expect(await soon { clock.waits == [.seconds(60)] })
    servers.say("board", "{}")
    clock.advance(by: .seconds(60))
    #expect(await soon { clock.waits == [.seconds(3600)] })
    #expect(await engine.rounds.count == 1 && landed == 1 && servers.asked.count == 12)
  }

  @Test("Only what the engine names is asked for, and out of season nothing") func addresses() async throws {
    servers.say("board", "{}")
    var from = Servers.from
    (from.schedule, from.stats, from.matchups) = (nil, nil, nil)
    await engine.say(on(false, from: from))
    let (_, task) = watch()
    #expect(await soon { clock.waits.count == 1 })
    #expect(servers.asked == ["board"])
    task.cancel()
    await task.value
    await engine.say(on(false, from: nil))
    let (_, off) = watch()
    #expect(await soon { clock.waits == [.seconds(3600)] })
    #expect(servers.asked == ["board"])
    off.cancel()
  }

  @Test("Stopped, nothing more goes out or in; back within the gap, the last round stands") func stopping() async throws {
    for name in ["board", "stats"] { servers.say(name, "{}") }
    await engine.say(on())
    let live = LiveWeek(engine: engine, get: servers.get, clock: clock, now: { [clock] in clock.date })
    func run() -> Task<Void, Never> { Task { await live.run { _ in } } }
    var task = run()
    #expect(await soon { clock.waits.count == 1 })
    task.cancel()
    await task.value
    #expect(clock.waits.isEmpty && servers.asked.count == 4)

    clock.advance(by: .seconds(10))
    task = run()
    #expect(await soon { clock.waits == [.seconds(50)] })
    #expect(servers.asked.count == 4)
    // Stopped in the middle of a round: what lands is let go.
    servers.hold()
    clock.advance(by: .seconds(50))
    #expect(await soon { servers.asked.count == 8 })
    task.cancel()
    servers.hold(false)
    await task.value
    #expect(await engine.rounds.count == 1)
    // And read again on coming back, however soon.
    task = run()
    #expect(await soon { clock.waits == [.seconds(60)] })
    #expect(await engine.rounds.count == 2)
    task.cancel()
  }

  @Test("Scores that land have a time of their own, and out of sight nothing is read") func league() async throws {
    try await withFolder { folder in
      for name in ["board", "stats"] { servers.say(name, "{}") }
      await engine.say(on())
      let saved = SavedSlices(folder)
      let league = League(engine: engine, saved: saved, get: servers.get, clock: clock, now: { [clock] in clock.date })
      league.open(LoadArg(username: "u", leagueId: "1"))
      #expect(await soon { league.round == 2 })
      #expect(servers.asked.isEmpty)
      league.inFront = true
      #expect(await soon { league.round == 5 && clock.waits.count == 3 })
      clock.advance(by: .seconds(60))
      #expect(await soon { league.round == 6 && league.scored == clock.date })
      #expect(servers.asked.count == 8)
      // Nothing but the scores was read: the league, and any screen kept, is as old as it was.
      #expect(league.week?.at == clock.start && league.week?.current == true)
      _ = try await league.ask(.standings)
      saved.finish()
      #expect(saved.read(.standings, of: LoadArg(username: "u", leagueId: "1"))?.at == clock.start)

      // With only the board they are as old as they were, and after a few rounds it says so. Points clear it.
      let then = clock.date
      servers.say("stats", "", status: 500)
      for _ in 0..<3 {
        #expect(league.scoresTrouble == nil)
        let round = league.round
        clock.advance(by: .seconds(60))
        #expect(await soon { league.round > round && clock.waits.contains(.seconds(60)) })
      }
      #expect(league.scored == then && league.scoresTrouble != nil && league.trouble == nil)
      servers.say("stats", "{}")
      clock.advance(by: .seconds(60))
      #expect(await soon { league.scoresTrouble == nil && league.scored == clock.date })

      league.inFront = false
      #expect(await soon { clock.waits.isEmpty })
      let asked = servers.asked.count
      let refreshes = await engine.calls.filter { $0 == "refresh" }.count
      for _ in 0..<60 { clock.advance(by: .seconds(60)) }
      try await Task.sleep(for: .milliseconds(50))
      #expect(servers.asked.count == asked)
      #expect(await engine.calls.filter { $0 == "refresh" }.count == refreshes)
      league.inFront = true
      #expect(await soon { servers.asked.count == asked + 4 })
    }
  }
}
