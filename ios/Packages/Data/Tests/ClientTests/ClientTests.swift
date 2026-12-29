import Engine
import Foundation
import Synchronization
import Testing
@testable import Client

@Suite struct Requests {
  static let state = URL(string: "https://api.sleeper.app/v1/state/nfl")!
  static func body(_ text: String) -> FetchReply { FetchReply(status: 200, headers: ["Content-Type": "application/json"], body: Data(text.utf8)) }

  @Test("Thirty-two go out at once to a server, however many are asked for, and each is asked once") func most() async throws {
    let wire = Wire(delay: .milliseconds(3)) { Self.body($0.url.lastPathComponent) }
    let client = Client(folder: nil, transport: wire.transport)
    try await withThrowingTaskGroup { group in
      for i in 0..<80 {
        group.addTask {
          let reply = try await client.get(URL(string: "https://api.sleeper.app/v1/league/\(i % 40)")!)
          #expect(reply.body == Data("\(i % 40)".utf8))
        }
      }
      try await group.waitForAll()
    }
    #expect(wire.state.withLock { $0.most } == Client.most)
    #expect(wire.asked.count < 80 && Set(wire.addresses).count == 40)
    // Failures give their place up too.
    wire.set { $0.down = true }
    for i in 0..<10 { await #expect(throws: URLError.self) { try await client.get(URL(string: "https://api.sleeper.app/\(i)")!) } }
    wire.set { $0.down = false }
    #expect(try await client.get(Self.state).status == 200)
  }

  @Test("A request on its way is shared, and dropped only when nobody waits for it") func sharing() async throws {
    let wire = Wire(delay: .milliseconds(60)) { _ in Self.body("{}") }
    let client = Client(folder: nil, transport: wire.transport)
    let one = Task { try await client.get(Self.state) }
    let two = Task { try await client.get(Self.state) }
    try await Task.sleep(for: .milliseconds(20))
    one.cancel()
    #expect(try await two.value.status == 200)
    #expect(wire.asked.count == 1)

    // Seven wait for a place behind the most there can be; dropped before their turn, they are never sent.
    let first = (0..<Client.most).map { i in Task { try await client.get(URL(string: "https://api.sleeper.app/a/\(i)")!) } }
    try await Task.sleep(for: .milliseconds(20))
    let rest = (0..<7).map { i in Task { try await client.get(URL(string: "https://api.sleeper.app/b/\(i)")!) } }
    try await Task.sleep(for: .milliseconds(10))
    for task in rest { task.cancel() }
    for task in first { _ = try await task.value }
    for task in rest { await #expect(throws: CancellationError.self) { try await task.value } }
    #expect(!wire.addresses.contains { $0.contains("/b/") })
    #expect(try await client.get(Self.state).status == 200)
  }

  @Test("A kept reply is checked, not read again, and a changed one replaces it") func checking() async throws {
    try await Wire.folder { folder in
      let text = Mutex("one")
      let wire = Wire { _ in Self.body(text.withLock { $0 }) }
      func get(_ url: URL = Self.state) async throws -> String {
        String(decoding: try await Client(folder: folder, transport: wire.transport).get(url).body, as: UTF8.self)
      }
      #expect(try await get() == "one")
      #expect(try await get() == "one")
      #expect(wire.asked.map { $0.headers["if-none-match"] } == [nil, Wire.tag(Data("one".utf8))])
      text.withLock { $0 = "two" }
      #expect(try await get() == "two")
      #expect(try await get() == "two")
      #expect(wire.asked.last?.headers["if-none-match"] == Wire.tag(Data("two".utf8)))

      // The site's snapshots are named by their hash: read once. Its manifest is checked.
      wire.set { $0.asked = [] }
      let snapshot = URL(string: "https://ff.sujeff.com/data/players.json?h=ad782ecdac770fc6eb9a62e44f90873fb97fb26b")!
      let manifest = URL(string: "https://ff.sujeff.com/data/manifest.json")!
      for url in [snapshot, snapshot, manifest, manifest] { #expect(try await get(url) == "two") }
      #expect(wire.asked.map(\.url) == [snapshot, manifest, manifest])

      // Not what its address names: passed on for the engine to turn down, and never kept.
      wire.set { $0.asked = [] }
      let wrong = URL(string: "https://ff.sujeff.com/data/players.json?h=ab")!
      for _ in 0..<2 { #expect(try await get(wrong) == "two") }
      #expect(wire.asked.map(\.url) == [wrong, wrong])

      // ESPN gives no version to check by.
      let board = URL(string: "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard")!
      wire.set { $0.asked = [] }
      _ = try await get(board)
      _ = try await get(board)
      #expect(wire.asked.count == 2 && wire.asked.allSatisfy { $0.headers["if-none-match"] == nil })

      // Offline, what is kept is not passed off as an answer: the engine has its own copy, with its age.
      wire.set { $0.down = true }
      await #expect(throws: URLError.self) { try await get() }

      // Let go once nobody has asked in a while.
      await Client(folder: folder, transport: wire.transport, now: { Date().addingTimeInterval(20 * 24 * 3600) }).tidy()
      #expect(try FileManager.default.contentsOfDirectory(atPath: folder.path(percentEncoded: false)).isEmpty)
    }
  }

  @Test("Only our worker is told which app is asking, and nobody who") func headers() async throws {
    let wire = Wire { _ in Self.body("{}") }
    let client = Client(folder: nil, worker: URL(string: "https://worker.test"), transport: wire.transport)
    let others = [
      "https://api.sleeper.app/v1/state/nfl", "https://ff.sujeff.com/data/manifest.json", "https://site.api.espn.com/a",
      "https://lm-api-reads.fantasy.espn.com/b", "https://raw.githubusercontent.com/c", "https://worker.test.example.com/d", "http://worker.test/e",
    ]
    for url in others { _ = try await client.get(FetchRequest(url: URL(string: url)!, headers: ["accept": "application/json"])) }
    #expect(wire.asked.allSatisfy { $0.headers == ["accept": "application/json", "user-agent": "CeeEmCee for iPhone"] && $0.body == nil })
    _ = try await client.post(Data("{}".utf8), to: "grades")
    _ = try await client.get(URL(string: "https://worker.test/status")!)
    let ours = wire.asked.suffix(2)
    #expect(ours.map(\.url.absoluteString) == ["https://worker.test/grades", "https://worker.test/status"])
    #expect(ours.allSatisfy { $0.headers["x-ceeemcee-app"] == "ios" } && ours.first?.body == Data("{}".utf8))
  }

  @Test("One that says too many is left alone for as long as it says") func resting() async throws {
    let clock = Mutex(Date())
    let wire = Wire { $0.url.host() == "api.sleeper.app" ? FetchReply(status: 429, headers: ["Retry-After": "40"]) : Self.body("{}") }
    let client = Client(folder: nil, transport: wire.transport, now: { clock.withLock { $0 } })
    #expect(try await client.get(Self.state).status == 429)
    #expect(try await client.get(Self.state).status == 429)
    #expect(try await client.get(URL(string: "https://ff.sujeff.com/data/manifest.json")!).status == 200)
    #expect(wire.asked.count == 2)
    clock.withLock { $0 += 41 }
    _ = try await client.get(Self.state)
    #expect(wire.asked.count == 3)
  }
}

@Suite struct Files {
  @Test("Text comes back as it went in, by any key, in this run and the next") func store() async throws {
    try await Wire.folder { folder in
      let store = FileStore(folder)
      let long = "https://api.sleeper.app/" + String(repeating: "x", count: 2000)
      store.set("a", "1\n2\n\u{2028} 🏈")
      store.set(long, "")
      store.set("b", "gone")
      store.remove("b")
      store.set("a b", "over")
      store.set("a b", "written")
      func check(_ store: FileStore) {
        #expect(store.get("a") == "1\n2\n\u{2028} 🏈")
        #expect(store.get(long) == "" && store.get("a b") == "written")
        #expect(store.get("b") == nil && store.get("c") == nil)
        #expect(store.keys().sorted() == ["a", "a b", long].sorted())
      }
      check(store)
      store.finish()
      check(store)
      check(FileStore(folder))
      store.remove("a")
      #expect(!store.keys().contains("a"))
      store.finish()
      #expect(FileStore(folder).get("a") == nil)
    }
  }

  @Test("On a full disk a write that fails leaves what was there") func full() async throws {
    try await Wire.folder { url in
      let store = FileStore(url)
      let full = Mutex(true)
      store.set("index", "one")
      store.finish()
      var folder = Folder(url)
      folder.put = { data, file in
        if full.withLock({ $0 }) { throw CocoaError(.fileWriteOutOfSpace) }
        try data.write(to: file)
      }
      let later = FileStore(folder)
      later.set("index", "two")
      later.set("new", "never")
      later.finish()
      #expect(later.get("index") == "one" && later.get("new") == nil && FileStore(url).keys() == ["index"])
      full.withLock { $0 = false }
      later.set("index", "three")
      later.finish()
      #expect(FileStore(url).get("index") == "three")
    }
  }

  @Test("A digest is SHA-1's, whatever the length") func digest() {
    // From coreutils' sha1sum: none, a block's edges, and more than one.
    let known = [0: "da39a3ee5e6b4b0d3255bfef95601890afd80709", 55: "c1c8bbdc22796e28c0e15163d20899b65621d65a", 56: "c2db330f6083854c99d4b5bfb6e8f29f201be699", 64: "0098ba824b5c16427bd7a1122a5a442a25ec644d", 1000: "291e9a6c66994949b57ba5e650361e98fc36b1ba"]
    for (count, hex) in known { #expect(sha1(Data(repeating: 0x61, count: count)) == hex) }
  }

  @Test("A file cut short, or another's, is no entry") func damage() async throws {
    try await Wire.folder { folder in
      let store = FileStore(folder)
      store.set("a", "text")
      store.finish()
      let file = try #require(try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil).first)
      for text in ["", "\n", "\nb\ntext"] {
        try Data(text.utf8).write(to: file)
        #expect(store.get("a") == nil)
      }
    }
  }
}
