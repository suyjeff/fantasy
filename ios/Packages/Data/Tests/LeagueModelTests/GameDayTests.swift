#if canImport(JavaScriptCore)
import Foundation
import Golden
import Slices
import Synchronization
import Testing
@testable import Engine
@testable import LeagueModel

/// The engine with JavaScript's clock held to the test's.
private struct Timed: LiveEngine {
  let engine: JSEngine
  let now: @Sendable () -> Date
  func set() async throws { _ = try await engine.evaluate("clock = \(Timestamp(now()).milliseconds)") }
  func live(_ replies: LiveArg) async throws -> PollSlice {
    try await set()
    return try await engine.live(replies)
  }
  func poll() async throws -> PollSlice {
    try await set()
    return try await engine.poll()
  }
}
private struct Line: Decodable {
  let starters: [PlayerID]
  let players: [PlayerID]
  let roster_id: Int
}

/// A Sunday played through `LiveWeek` and the real engine, a round a minute, against sums of the raw stats made here.
@MainActor @Suite struct GameDays {
  @Test("Every score ends as a separate sum of the raw stats, corrections included, and none is asked for out of sight")
  func sunday() async throws {
    let day = Recordings.day
    let clock = HandClock(Date(timeIntervalSince1970: day.frames[0].at / 1000))
    let frame: @Sendable () -> Int = { day.frames.lastIndex { $0.at <= Timestamp(clock.date).milliseconds + 1 } ?? 0 }
    let js = JSEngine(EngineHost(site: nil, kept: MemoryStore(), fetch: { Recordings.reply("wk13", $0) }), before: Recordings.clock(day.frames[0].at))
    let league = try await js.load(Recordings.arg("wk13"))
    try await js.build()
    let engine = Timed(engine: js, now: { clock.date })

    let asked = Log<(host: String, at: Date)>()
    let live = LiveWeek(
      engine: engine,
      get: { url in
        asked.add((url.host() ?? "", clock.date))
        let now = day.frames[frame()]
        let body = url.host()!.hasSuffix("espn.com") ? now.board : url.path().contains("/schedule/") ? now.schedule : url.path().contains("/stats/") ? now.stats : now.matchups
        return FetchReply(status: 200, body: Data(body.utf8))
      }, clock: clock, now: { clock.date })
    var landed = 0
    var last: PollSlice?
    func run() -> Task<Void, Never> {
      Task {
        await live.run { _ in
          last = try? await engine.poll()
          landed += 1
        }
      }
    }

    // What each frame's stats come to, and what the engine makes of them.
    let scoring = try Self.scoring(league.leagueId)
    func sums(_ frame: Int) throws -> [PlayerID: Double] {
      let stats = try JSONDecoder().decode([String: [String: Double]].self, from: Data(day.frames[frame].stats.utf8))
      var out: [PlayerID: Double] = [:]
      for (id, line) in stats {
        var sum = 0.0
        for (stat, count) in line { sum += count * (scoring[stat] ?? 0) }
        out[PlayerID(id)] = (sum * 100).rounded() / 100
      }
      return out
    }
    /// Checks every matchup; gives how many teams had a score, and the players' that did.
    func check(_ frame: Int) async throws -> (teams: Int, of: [PlayerID: Double]) {
      let want = try sums(frame)
      let lines = try JSONDecoder().decode([Line].self, from: Data(day.frames[frame].matchups.utf8))
      let teams = Dictionary(uniqueKeysWithValues: lines.map { (TeamID("\($0.roster_id)"), $0) })
      let week = try await js.ask(.week)
      // Monday's game is still to come at the end, so the live score never leaves.
      #expect(week.phase == .live, "\(frame)")
      let rows = [week.matchup].compactMap { $0 } + week.others
      #expect(rows.count == lines.count / 2)
      var seen: [PlayerID: Double] = [:]
      var scored = 0
      for row in rows {
        let slice = try #require(try await js.ask(.matchup, MatchupArg(row.a.team.id, row.b.team.id)))
        for (side, slots) in [(row.a, slice.pairs.map(\.a) + slice.benchA), (row.b, slice.pairs.map(\.b) + slice.benchB)] {
          let line = try #require(teams[side.team.id])
          let sum = line.starters.reduce(0) { $0 + (want[$1] ?? 0) }
          if side.score.kind != .proj {
            scored += 1
            #expect(abs((side.score.value.n ?? .nan) - sum) < 0.006, "\(side.team.id) at \(frame)")
          }
          for slot in slots.compactMap({ $0 }) where slot.score.kind != .proj {
            guard let id = slot.player?.id else { continue }
            seen[id] = slot.score.value.n
            #expect(abs((slot.score.value.n ?? .nan) - (want[id] ?? 0)) < 0.006, "\(id) at \(frame)")
          }
        }
        // The two screens agree.
        #expect(slice.matchup.a.score == row.a.score && slice.matchup.b.score == row.b.score)
      }
      return (scored, seen)
    }

    var task = run()
    var at = -1
    var had: [Int: [PlayerID: Double]] = [:]
    let checks = Set(day.corrections.flatMap { [$0.frame - 1, $0.frame] } + [day.frames.count - 1])
    var away = false
    while at < day.frames.count - 1 {
      #expect(await soon { clock.waits.count == 1 })
      if frame() != at {
        at = frame()
        if checks.contains(at) { had[at] = try await check(at).of }
        if at == 10, !away {
          // The app goes to the background for twenty minutes of the early games.
          away = true
          #expect(last?.poll == true)
          task.cancel()
          await task.value
          let before = asked.items.count
          for _ in 0..<20 { clock.advance(by: .seconds(60)) }
          try await Task.sleep(for: .milliseconds(20))
          #expect(asked.items.count == before && clock.waits.isEmpty)
          task = run()
          #expect(await soon { asked.items.count == before + 4 })
          continue
        }
      }
      clock.advance(by: try #require(clock.waits.first))
    }
    #expect(await soon { clock.waits.count == 1 })
    #expect(away)
    let final = try await check(day.frames.count - 1)
    print("game day: \(landed) rounds, \(asked.items.count) requests, \(final.teams) teams and \(final.of.count) players scored")
    #expect(final.teams == league.teams.count && final.of.count > 100)
    for fix in day.corrections {
      let (before, after) = try (#require(had[fix.frame - 1]?[fix.player]), #require(had[fix.frame]?[fix.player]))
      #expect(after < before, "\(fix.player)")
    }
    // The last game is over: it waits for Monday's, a quarter of an hour ahead.
    #expect(last?.poll == false && last?.settled == false && last?.wake != nil)
    task.cancel()
    // A round a minute, and four requests to a round.
    let rounds = asked.items.filter { $0.host == "site.api.espn.com" }.map(\.at)
    #expect(zip(rounds, rounds.dropFirst()).allSatisfy { $1.timeIntervalSince($0) >= 59.9 })
    #expect(asked.items.count == rounds.count * 4)
  }

  private static func scoring(_ league: LeagueID) throws -> [String: Double] {
    struct League: Decodable { let scoring_settings: [String: Double] }
    let reply = Recordings.reply("wk13", FetchRequest(url: URL(string: "https://api.sleeper.app/v1/league/\(league)")!))
    return try JSONDecoder().decode(League.self, from: reply.body).scoring_settings
  }
}
#endif
