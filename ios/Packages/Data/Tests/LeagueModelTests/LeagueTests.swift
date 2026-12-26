import Engine
import Foundation
import Slices
import Testing
@testable import LeagueModel

@MainActor @Suite struct Leagues {
  static let mine = LoadArg(username: "u", leagueId: "1")
  static let other = LoadArg(username: "u", leagueId: "2")

  @Test("The last visit's week shows at once with its age, then the engine's in its place") func order() async throws {
    try await withFolder { folder in
      let (engine, clock, saved) = (StandIn(), HandClock(), SavedSlices(folder))
      let was = try await StandIn("live13").ask(.week, NoArg())
      let then = Date(timeIntervalSince1970: 1_795_900_000)
      saved.write(was, at: then, for: .week, of: Self.mine)
      saved.finish()

      let league = League(engine: engine, saved: saved, clock: clock, now: { clock.date })
      league.inFront = true
      await engine.hold()
      league.open(Self.mine)
      // Before anything has had a turn.
      #expect(league.week == Shown(was, at: then, current: false))
      #expect(league.stage == .opening(""))
      #expect(await soon { league.stage == .opening("Reading rosters") })
      #expect(league.round == 0 && league.last(.week)?.slice == was)
      let asking = Task { try await league.ask(.standings) }
      await engine.go()

      let new = try await StandIn().ask(.week, NoArg())
      #expect(await soon { league.week?.current == true && clock.waits.count == 2 })
      #expect(league.week == Shown(new, at: clock.date, current: true))
      #expect(league.stage == .ready && league.trouble == nil && !league.refreshing)
      #expect(try await !asking.value.rows.isEmpty)
      // The week is not shown until its stakes are in, since there was one to look at.
      let calls = await engine.calls.filter { $0 != "standings" }
      #expect(calls == ["load", "build", "season", "week", "widget", "refresh", "week", "widget", "extras", "week", "widget"])

      // Kept once it is quiet, and only then.
      #expect(clock.waits == [League.quiet, League.every])
      clock.advance(by: League.quiet)
      #expect(await soon { await engine.calls.last == "save" })
      saved.finish()
      #expect(saved.read(.week, of: Self.mine)?.slice == new && saved.read(.widget, of: Self.mine) != nil)
      #expect(league.last(.standings) != nil && saved.read(.standings, of: Self.other) == nil)
    }
  }

  @Test("A first visit says what it is on, and shows the week before its stakes") func first() async throws {
    try await withFolder { folder in
      let (engine, clock) = (StandIn(), HandClock())
      let league = League(engine: engine, saved: SavedSlices(folder), clock: clock, now: { clock.date })
      #expect(league.stage == .closed)
      await #expect(throws: CancellationError.self) { try await league.ask(.week) }
      league.open(Self.mine)
      #expect(league.week == nil)
      #expect(await soon { league.round == 2 })
      #expect(await engine.calls.filter { $0 != "save" } == ["load", "build", "week", "widget", "season", "week", "widget"])
      #expect(league.week?.current == false && league.week?.at == Date(timeIntervalSince1970: 1_795_990_000))
      // Out of sight, nothing is read.
      #expect(await !engine.calls.contains("refresh"))
      league.inFront = true
      #expect(await soon { league.week?.current == true })
    }
  }

  @Test("With no network the last visit's stands, and says why; it tries again by itself") func offline() async throws {
    try await withFolder { folder in
      let (engine, clock) = (StandIn(), HandClock())
      await engine.fail("refresh")
      let league = League(engine: engine, saved: SavedSlices(folder), clock: clock, now: { clock.date })
      league.inFront = true
      league.open(Self.mine)
      #expect(await soon { league.trouble != nil && clock.waits.contains(League.again) })
      #expect(league.trouble == "No network." && league.stage == .ready && league.week?.current == false)
      await engine.fix()
      clock.advance(by: League.again)
      #expect(await soon { league.week?.current == true })
      #expect(league.trouble == nil)
    }
  }

  @Test("One that doesn't open says so, over the last visit's, and opens again when asked") func failing() async throws {
    try await withFolder { folder in
      let (engine, clock, saved) = (StandIn(), HandClock(), SavedSlices(folder))
      saved.write(try await engine.ask(.week, NoArg()), at: clock.date, for: .week, of: Self.mine)
      saved.finish()
      await engine.fail("load")
      let league = League(engine: engine, saved: saved, clock: clock, now: { clock.date })
      league.open(Self.mine)
      #expect(await soon { league.stage == .failed("No network.") })
      #expect(league.week != nil)
      await #expect(throws: StandIn.Broken.self) { try await league.ask(.standings) }
      await engine.fix()
      await league.retry()
      #expect(await soon { league.stage == .ready && league.round == 1 })
    }
  }

  @Test("A refresh builds again only when the model has to, and two at once are one") func refreshing() async throws {
    try await withFolder { folder in
      let (engine, clock) = (StandIn(), HandClock())
      let league = League(engine: engine, saved: SavedSlices(folder), clock: clock, now: { clock.date })
      league.open(Self.mine)
      #expect(await soon { league.round == 2 })
      @MainActor func done(_ change: RefreshSlice.Change) async -> [String] {
        await engine.forget()
        await engine.next(change)
        async let one: Void = league.refresh()
        async let two: Void = league.refresh()
        _ = await (one, two)
        #expect(!league.refreshing)
        return await engine.calls.filter { $0 != "save" }
      }
      #expect(await done(.figures) == ["refresh", "week", "widget", "extras", "week", "widget"])
      #expect(await done(.model) == ["refresh", "build", "season", "week", "widget", "extras", "week", "widget"])
      try await league.setRead(ReadArg("1", pct: 0.1))
      #expect(league.round == 7)
    }
  }

  @Test("Another league opened meanwhile is the one that lands") func overtaken() async throws {
    try await withFolder { folder in
      let (engine, clock) = (StandIn(), HandClock())
      let league = League(engine: engine, saved: SavedSlices(folder), clock: clock, now: { clock.date })
      await engine.hold()
      league.open(Self.mine)
      let asking = Task { try await league.ask(.standings) }
      #expect(await soon { await engine.calls == ["load"] })
      league.open(Self.other)
      league.open(Self.other)
      #expect(await soon { await engine.calls == ["load", "load"] })
      await engine.go()
      #expect(await soon { league.stage == .ready })
      #expect(league.about?.leagueId == "2")
      await #expect(throws: CancellationError.self) { try await asking.value }
      #expect(await engine.calls.filter { $0 == "build" }.count == 1)
    }
  }
}
