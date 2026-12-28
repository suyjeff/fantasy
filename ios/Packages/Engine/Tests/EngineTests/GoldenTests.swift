#if canImport(JavaScriptCore)
import Foundation
import Golden
import Slices
import Testing
@testable import Engine

extension String {
  /// This text as a JavaScript string.
  var literal: String { get throws { String(decoding: try JSONEncoder().encode(self), as: UTF8.self) } }
}

/// One at a time: each engine is a JavaScript heap of a hundred megabytes or so.
@Suite(.serialized) struct GoldenLeagues {
  // asgm11 was captured as a built league, with no replies to load it from, so no test here can open it.
  static let names = ["preseason", "wk5", "superflex9", "wk13", "live13", "results13", "playoffs15"]

  @Test("Every golden league but asgm11 is asked for") func all() throws {
    #expect(try Set(Golden.leagues()) == Set(Self.names + ["asgm11"]))
  }

  @Test("Every screen says what ios/Fixtures has, through the host and the Swift kernel", arguments: names)
  func screens(_ name: String) async throws {
    let live = name == "live13"
    let from = live ? "wk13" : name
    let engine = Recordings.engine(from)
    #expect(try await engine.evaluate("new Intl.DateTimeFormat().resolvedOptions().timeZone") == "America/New_York")
    let league = try await engine.load(Recordings.arg(from))
    try await engine.build()
    if live {
      let replies = Recordings.all.live
      _ = try await engine.evaluate("clock = \(replies.at)")
      let next = try await engine.live(replies.arg)
      #expect(next.poll)
    }
    try await engine.extras()
    try await engine.readPlays()

    struct Open: Encodable {
      let me: String
      let teams: [TeamID]
      let week: Int
    }
    let open = Open(me: league.me?.rawValue ?? "", teams: league.teams.map(\.id), week: league.week)
    _ = try await engine.evaluate(Recordings.walk)
    let said = try JSON(await engine.evaluate("walk.everyScreen(\(String(decoding: JSONEncoder().encode(open), as: UTF8.self).literal))"))
    #expect(said.fields.keys.sorted() == ScreenName.allCases.map(\.rawValue).sorted())
    for (screen, cases) in said.fields {
      let want = JSON.array(try Golden.cases(name, screen).map { .object(["arg": $0.arg, "out": $0.out]) })
      let wrong = cases.differences(from: want, at: screen)
      #expect(wrong.isEmpty, "\(name): \(wrong.count) differences, first \(wrong.prefix(5).joined(separator: "; "))")
    }
  }

  @Test("A reveal unlocks when Node says, all 18 weeks, either side of the November clock change") func gates() async throws {
    let engine = Recordings.engine("wk13")
    _ = try await engine.evaluate(Recordings.walk)
    let gates = try JSON(await engine.evaluate("walk.gates(\(Recordings.all.live.schedule.literal))"))
    let want = Recordings.all.gates
    #expect(want.count == 18)
    #expect(gates == .array(want.map { .number($0) }))
    // And by Foundation's calendar: 6 AM in New York, from four hours behind UTC to five.
    let zone = try #require(TimeZone(identifier: "America/New_York"))
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = zone
    let dates = want.map { Timestamp(milliseconds: $0).date }
    #expect(dates.allSatisfy { calendar.component(.hour, from: $0) == 6 && calendar.component(.minute, from: $0) == 0 })
    #expect(Set(dates.map { zone.secondsFromGMT(for: $0) / 3600 }) == [-4, -5])
  }
}
#endif
