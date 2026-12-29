#if canImport(JavaScriptCore)
import Client
import Foundation
import Golden
import Slices
import Synchronization
import Testing
@testable import Engine
@testable import LeagueModel

/// The real engine, client and files, opened twice. That every screen of a restored build matches is
/// src/native/__tests__/saved.test.ts; this is that the phone's files bring it back.
@MainActor @Suite(.serialized) struct Restored {
  @Test("What a visit leaves opens the next with no network, and says the same", arguments: ["wk13", "playoffs15"])
  func offline(_ name: String) async throws {
    try await withFolder { folder in
      let net = Net()
      @MainActor func open() -> (League, () -> Void) {
        let client = Client(folder: folder.appending(path: "http"), site: nil, transport: { request in
          net.asked.withLock { $0 += 1 }
          if net.down.withLock({ $0 }) { throw URLError(.notConnectedToInternet) }
          let reply = Recordings.reply(name, FetchRequest(url: request.url))
          // The recording lacks weeks a league is not saved without.
          return reply.status == 404 ? FetchReply(status: 200, body: Data("[]".utf8)) : reply
        })
        let files = FileStore.areas(in: folder.appending(path: "engine"))
        let slices = SavedSlices(folder.appending(path: "slices"))
        let engine = JSEngine(EngineHost(site: nil, kept: MemoryStore(), files: files, fetch: client.fetch), before: Recordings.clock(Recordings.all.leagues[name]!.at))
        let league = League(engine: engine, saved: slices)
        league.open(Recordings.arg(name))
        return (league, { slices.finish(); files.values.forEach { ($0 as! FileStore).finish() } })
      }
      let screens: [(String, @MainActor (League) async throws -> JSON)] = [
        ("race", { try await said($0.ask(.race)) }), ("lineup", { try await said($0.ask(.lineup)) }),
        ("power", { try await said($0.ask(.power)) }), ("roster", { try await said($0.ask(.roster)) }),
        ("players", { try await said($0.ask(.players, PlayersArg())) }),
      ]

      let (first, written) = open()
      #expect(first.week == nil)
      #expect(await soon { first.round >= 2 || first.trouble != nil })
      #expect(first.about?.saved == false && first.trouble == nil)
      var was: [String: JSON] = [:]
      for (screen, ask) in screens { was[screen] = try await ask(first) }
      let week = first.week
      // Out of sight, it saves at once; the engine's files are written behind it.
      let index = folder.appending(path: "engine/leagues")
      #expect(await soon { written(); return (try? FileManager.default.contentsOfDirectory(atPath: index.path()).count) ?? 0 >= 2 })
      try await Task.sleep(for: .seconds(1))
      written()

      net.down.withLock { $0 = true }
      net.asked.withLock { $0 = 0 }
      let clock = ContinuousClock()
      var second: League!
      let took = clock.measure { second = open().0 }
      print("\(name): the last visit's week in \(took)")
      #expect(second.week?.slice == week?.slice && second.week?.current == false)
      let ready = await clock.measure { #expect(await soon { second.round >= 1 || second.stage != .opening(nil) && second.trouble != nil }) }
      print("\(name): the engine open on what was saved in \(ready), \(net.asked.withLock { $0 }) requests")
      #expect(second.stage == .ready && second.about?.saved == true)
      #expect(net.asked.withLock { $0 } == 0)
      #expect(second.week?.slice == week?.slice)
      for (screen, ask) in screens {
        let wrong = try await ask(second).differences(from: was[screen]!, at: screen)
        #expect(wrong.isEmpty, "\(wrong.prefix(3))")
      }
    }
  }
}
/// What both visits share.
private final class Net: Sendable {
  let down = Mutex(false)
  let asked = Mutex(0)
}
private func said(_ slice: some Encodable) throws -> JSON { try JSON(JSONEncoder().encode(slice)) }
#endif
