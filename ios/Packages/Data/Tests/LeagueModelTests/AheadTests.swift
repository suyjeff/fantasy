import Foundation
import Slices
import Testing
@testable import LeagueModel

/// What is there before it is asked for.
@MainActor struct AheadTests {
  private static let mine = LoadArg(username: "u", leagueId: "1"), other = LoadArg(username: "u", leagueId: "2")

  @Test("A place has what it said last, its own kind only, until it has nothing") func answers() {
    let answers = Answers()
    answers.keep("a", at: ["player/1", 0])
    #expect(answers.last(at: ["player/1", 0]) == "a")
    #expect(answers.last(at: ["player/1", 1], as: String.self) == nil)
    #expect(answers.last(at: ["player/1", 0], as: Int.self) == nil)
    answers.keep(String?.none, at: ["player/1", 0])
    #expect(answers.last(at: ["player/1", 0], as: String.self) == nil)
  }

  @Test("What was expected gives way to what was said, and an old one never replaces a newer") func expected() {
    let answers = Answers()
    answers.expect("new")
    answers.expect("old", old: true)
    #expect(answers.last(at: ["lineup"]) == "new")
    answers.keep("said", at: ["lineup"])
    answers.expect("old", old: true)
    #expect(answers.last(at: ["lineup"]) == "said")
    #expect(answers.last(at: ["elsewhere"], as: String.self) == nil)
  }

  @Test("Only so many are kept, the newest") func most() {
    let answers = Answers()
    for i in 0...Answers.most { answers.keep(i, at: [i]) }
    #expect(answers.last(at: [0], as: Int.self) == nil)
    #expect(answers.last(at: [Answers.most]) == Answers.most)
  }

  @Test("Once a league is up, the other tabs' pages are there before they are opened, and go with it") func ahead() async throws {
    try await withFolder { folder in
      let (engine, clock, saved) = (StandIn(), HandClock(), SavedSlices(folder))
      let league = League(engine: engine, saved: saved, looksAhead: true, clock: clock, now: { clock.date })
      league.inFront = true
      league.open(Self.mine)
      #expect(await soon { league.answers.last(at: [], as: LineupSlice.self) != nil && league.answers.last(at: [], as: RosterSlice.self) != nil })
      #expect(await soon { await engine.calls.contains("trades") })
      saved.finish()
      league.open(Self.other)
      #expect(league.answers.last(at: [], as: LineupSlice.self) == nil)
    }
  }

  @Test("The last visit's pages are there while the league is still being read") func recalled() async throws {
    try await withFolder { folder in
      let (engine, saved) = (StandIn(), SavedSlices(folder))
      saved.write(try await engine.ask(.power, NoArg()), at: Date(), for: .power, of: Self.mine)
      saved.finish()
      await engine.hold()
      let league = League(engine: engine, saved: saved, looksAhead: true)
      league.open(Self.mine)
      #expect(await soon { league.answers.last(at: [], as: PowerSlice.self) != nil })
      #expect(league.stage != .ready)
      await engine.go()
    }
  }

  @Test("What a quick save leaves out is saved once the app is out of sight") func owed() async throws {
    try await withFolder { folder in
      let (engine, clock) = (StandIn(), HandClock())
      await engine.leaveOut()
      let league = League(engine: engine, saved: SavedSlices(folder), clock: clock, now: { clock.date })
      league.inFront = true
      league.open(Self.mine)
      #expect(await soon { league.stage == .ready && league.round >= 3 && !league.refreshing })
      #expect(await soon {
        clock.advance(by: League.quiet)
        return await engine.calls.contains("save")
      })
      #expect(await engine.wholes == 0)
      league.inFront = false
      #expect(await soon { await engine.wholes == 1 })
    }
  }
}
