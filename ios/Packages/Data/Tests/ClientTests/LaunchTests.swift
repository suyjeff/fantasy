#if canImport(JavaScriptCore)
import Foundation
import Golden
import Slices
import Testing
@testable import Client
@testable import Engine

/// The engine over the client over the recorded week 13 league and the site's snapshots of it.
@Suite struct Launches {
  static let at = Recordings.all.leagues["wk13"]!.at

  static func wire() -> Wire {
    Wire { request in
      if request.url.host() == "ff.sujeff.com" {
        return Recordings.site[request.url.path()].map { FetchReply(status: 200, body: Data($0.utf8)) } ?? FetchReply(status: 404)
      }
      return Recordings.reply("wk13", FetchRequest(url: request.url))
    }
  }
  /// The app opened `later` seconds after the league was recorded: loaded from what is kept, then read again where due.
  static func launch(_ wire: Wire, in folder: URL, later: Double = 0) async throws -> LoadedSlice {
    let client = Client(folder: folder.appending(path: "http"), transport: wire.transport)
    let files = FileStore.areas(in: folder)
    let host = EngineHost(kept: MemoryStore(), files: files, fetch: client.fetch)
    let engine = JSEngine(host, before: Recordings.clock(at + later * 1000))
    let league = try await engine.load(Recordings.arg("wk13"))
    try await engine.build()
    let read = try await engine.refresh()
    #expect(read.change == .none && read.unread == nil && read.at != nil)
    // What waits for a quiet moment to be written.
    try await Task.sleep(for: .milliseconds(800))
    for store in files.values { (store as! FileStore).finish() }
    return league
  }

  @Test("A first launch takes under 2.5 MB, and one an hour later asks only for what moves") func launches() async throws {
    try await Wire.folder { folder in
      let wire = Self.wire()
      let first = try await Self.launch(wire, in: folder)
      let asked = wire.asked
      // Nothing twice, but for what has no answer in the recording.
      #expect(asked.count - Set(asked).count <= 2)
      let replies = try asked.map { try Recordings.sent(wire.state.withLock { $0.answer }($0).body) }
      let bytes = replies.reduce(0, +)
      print("first launch: \(asked.count) requests, \(bytes) bytes compressed")
      #expect(bytes < 2_500_000)
      #expect(wire.state.withLock { $0.most } <= 2 * Client.most)

      wire.set { $0.asked = [] }
      let second = try await Self.launch(wire, in: folder, later: 3600)
      #expect(second.teams == first.teams)
      print("an hour later: \(wire.asked.count) requests\n" + wire.addresses.sorted().joined(separator: "\n"))
      // The league's own data, and what moves in the NFL's week: the calendar, kickoffs, adds and props. No players, stats,
      // projections or rankings, and no week that is over; of last season, only whether the league and its rosters still stand.
      let league = second.leagueId.rawValue
      let before = "100000000000007549"
      let own = [
        "/league/\(before)", "/league/\(before)/rosters",
        "/league/\(league)", "/league/\(league)/rosters", "/league/\(league)/users", "/league/\(league)/winners_bracket",
        "/league/\(league)/losers_bracket", "/league/\(league)/transactions/13",
      ] + (13...18).map { "/league/\(league)/matchups/\($0)" }
      let moving = ["/v1/state/nfl", "/schedule/nfl/regular/2026", "/lines/available", "/v1/players/nfl/trending/add", "/data/manifest.json"]
      for url in wire.asked.map(\.url) {
        let path = url.path()
        #expect(own.contains(where: { path == "/v1" + $0 }) || moving.contains(path) || path.hasSuffix("/leagues/nfl/2026"), "\(url)")
      }
      // All of them checks of what is kept, and nothing has changed: only what has no answer in the recording came back whole.
      let whole = wire.asked.filter { $0.headers["if-none-match"] == nil }
      #expect(whole.allSatisfy { $0.url.path().hasSuffix("_bracket") }, "\(whole.map(\.url))")
    }
  }
}
#endif
