#if canImport(JavaScriptCore)
import Foundation
import Golden
import Slices
import Testing
@testable import Engine

@Suite(.serialized) struct Host {
  /// Waits for something another thread is about to do.
  func soon(_ happened: () async throws -> Bool) async throws -> Bool {
    for _ in 0..<500 {
      if try await happened() { return true }
      try await Task.sleep(for: .milliseconds(10))
    }
    return false
  }

  @Test("A league opens, answers in types, and takes a read, a grade and a reveal seen") func typed() async throws {
    let kept = MemoryStore()
    let progress = Log<String>()
    let engine = Recordings.engine("superflex9", kept: kept)
    let league = try await engine.load(Recordings.arg("superflex9")) { progress.add($0) }
    #expect(progress.items.first == "you" && progress.items.last == "history")
    #expect(league.week == 9 && league.teams.count == 12 && league.me != nil)
    try await engine.build()

    let standings = try #require(Golden.cases("superflex9", "standings").first)
    #expect(try await engine.ask(.standings) == JSONDecoder().decode(StandingsSlice.self, from: standings.out.data()))
    let search = try #require(Golden.cases("superflex9", "search").first { $0.arg["query"] == .string("odds") })
    #expect(try await engine.ask(.search, SearchArg("odds")) == JSONDecoder().decode(SearchSlice.self, from: search.out.data()))
    #expect(try await engine.ask(.roundRecap, RoundRecapArg()) == nil)

    let player = try #require(await engine.ask(.players, PlayersArg(own: .mine, limit: 1)).rows.first).player.id
    try await engine.setRead(ReadArg(player, pct: 0.1, scope: .season))
    let reads = try await engine.ask(.settings).reads
    #expect(reads.map(\.player.id) == [player] && reads.first?.scope == .season)

    var steps: [JobSlice] = []
    for try await step in engine.run(.trades) { steps.append(step) }
    #expect(steps.last?.state == .done)
    #expect(steps.count > 1 && steps.dropLast().allSatisfy { $0.state == .running && $0.changed })
    let idea = try #require(await engine.ask(.tradeIdeas, TradeIdeasArg(limit: 1)).cards.first?.versions.first)
    let trade = TradeArg(partner: idea.partner.id, give: idea.give.map(\.player.id), get: idea.get.map(\.player.id))
    let me = try #require(await engine.ask(.settings).team?.id)
    let moves = trade.give.map { DealArg.Move($0, from: me, to: trade.partner) } + trade.get.map { .init($0, from: trade.partner, to: me) }
    let deal = PriceArg(DealArg(teams: [me, trade.partner], moves: moves))
    try await engine.grade(GradeArg(trade, .no, why: .lopsided))
    #expect(try await engine.ask(.deal, deal).graded == .no)
    try await engine.grade(GradeArg(trade, nil))
    #expect(try await engine.ask(.deal, deal).graded == nil)

    let week = try #require(await engine.ask(.week).reveal.week)
    #expect(try await !engine.ask(.week).reveal.seen)
    try await engine.sawReveal(week: week)
    #expect(try await engine.ask(.week).reveal.seen)
    #expect(!kept.keys().isEmpty)
    try await engine.forget()
    #expect(try await engine.ask(.settings).reads.isEmpty)
    #expect(try await !engine.ask(.week).reveal.seen)

    try await engine.readNews([player])
    #expect(try await engine.refresh().change != .model)
    _ = try await engine.poll()
  }

  @Test("A job stops when nobody is left waiting for it, and not before") func jobs() async throws {
    let engine = Recordings.engine("superflex9")
    _ = try await engine.load(Recordings.arg("superflex9"))
    try await engine.build()

    var id: JobID?
    for try await step in engine.run(.trades, slice: .milliseconds(1)) {
      #expect(step.state == .running)
      id = step.id
      break
    }
    let left = try #require(id)
    // Gone from the engine: a step finds no such job, and answers with no screens.
    #expect(try await soon { try JSON(await engine.evaluate("engine.step(\(left.rawValue.literal), 0)"))["state"] == .string("cancelled") })
    #expect(try await engine.ask(.tradeIdeas, TradeIdeasArg()).search == .none)

    // Two at once share it, and one leaving doesn't end it for the other.
    let other = Task { for try await _ in engine.run(.trades, slice: .milliseconds(1)) { break } }
    var last: JobSlice?
    for try await step in engine.run(.trades, slice: .milliseconds(1)) { last = step }
    try await other.value
    #expect(last?.state == .done)
    #expect(try await engine.ask(.tradeIdeas, TradeIdeasArg()).search == .done)

    // Done already, it says so at once.
    var ends: [JobSlice.State] = []
    for try await step in engine.run(.trades) { ends.append(step.state) }
    #expect(ends == [.done])

    // One whose league is built again under it ends as cancelled.
    try await engine.build()
    ends = []
    for try await step in engine.run(.trades, slice: .milliseconds(1)) {
      if ends.isEmpty { try await engine.build() }
      ends.append(step.state)
    }
    #expect(ends.last == .cancelled && ends.dropLast().allSatisfy { $0 == .running })
  }

  @Test("What JavaScript throws arrives with its message and where") func throwing() async throws {
    let reports = Log<ScriptError>()
    let engine = Recordings.engine("superflex9", report: { reports.add($0) })
    let closed = await #expect(throws: ScriptError.self) { try await engine.ask(.week) }
    #expect(closed?.message == "No league is open: load, then build.")
    #expect(closed?.stack?.isEmpty == false)
    let unbuilt = await #expect(throws: ScriptError.self) { try await engine.build() }
    #expect(unbuilt?.message == "Nothing is loaded.")
    // One that answers later but throws at once.
    let early = await #expect(throws: ScriptError.self) { try await engine.refresh() }
    #expect(early?.message == closed?.message)
    #expect([closed, unbuilt, early].allSatisfy { $0?.isForPeople == false })

    // Nobody waits on a timer, so what it throws is reported.
    _ = try await engine.evaluate("clearTimeout(setTimeout(() => { throw new Error('never') }, 1)); setTimeout((x) => { throw new Error(x) }, 5, 'late')")
    #expect(try await soon { !reports.items.isEmpty })
    #expect(reports.items.map(\.message) == ["late"])
    #expect(try await engine.evaluate("String(1 + 1)") == "2")
  }

  @Test("A network that is down, or says no, fails the load and not the engine") func failing() async throws {
    let down = Recordings.engine("superflex9") { _ in throw URLError(.notConnectedToInternet) }
    await #expect(throws: ScriptError.self) { try await down.load(Recordings.arg("superflex9")) }
    #expect(try await down.evaluate("typeof engine.load") == "function")

    let gone = Recordings.engine("superflex9") { _ in FetchReply(status: 503) }
    let error = await #expect(throws: ScriptError.self) { try await gone.load(Recordings.arg("superflex9")) }
    #expect(error?.message.contains("503") == true)
    #expect(error?.said(or: "Check your connection.") == "Check your connection.")
    // What it says to people goes through as it is, by the engine's word for it.
    let nobody = Recordings.engine("superflex9") { _ in FetchReply(status: 200, body: Data("null".utf8)) }
    let unknown = await #expect(throws: ScriptError.self) { try await nobody.load(LoadArg(username: "nobody", leagueId: "1")) }
    #expect(unknown?.isForPeople == true && unknown?.said(or: "") == unknown?.message)
  }

  @Test("The site's snapshots are asked for afresh, and trusted by their digest") func snapshots() async throws {
    let asked = Log<FetchRequest>()
    let at = Recordings.all.leagues["superflex9"]!.at
    let stats = Recordings.all.leagues["superflex9"]!.replies.keys.filter { $0.contains("/stats/nfl/regular/2026/") }.sorted()
    let paths = stats.map { String($0.dropFirst("https://api.sleeper.app".count)) }
    try #require(paths.count >= 2)
    func entry(_ hash: String) -> String {
      #"{"file":"/data/empty.json","fetchedAt":\#(at),"final":true,"trim":"stats","trimVersion":0,"bytes":2,"hash":"\#(hash)"}"#
    }
    // The first with the SHA-1 of "{}", the second with another's.
    let manifest = #"{"v":1,"builtAt":\#(at),"files":{"\#(paths[0])":\#(entry("bf21a9e8fbc5a3846fb05b4fa0859e0917b2202f")),"\#(paths[1])":\#(entry("00"))}}"#
    let engine = Recordings.engine("superflex9") { request in
      asked.add(request)
      return switch request.url.path() {
      case "/data/manifest.json": FetchReply(status: 200, body: Data(manifest.utf8))
      case "/data/empty.json": FetchReply(status: 200, body: Data("{}".utf8))
      default: Recordings.reply("superflex9", request)
      }
    }
    _ = try await engine.load(Recordings.arg("superflex9"))
    let addresses = asked.items.map(\.url.absoluteString)
    #expect(addresses.contains("https://ff.sujeff.com/data/manifest.json"))
    #expect(!addresses.contains(stats[0]) && addresses.contains(stats[1]))
    #expect(asked.items.allSatisfy { $0.url.host() != "api.sleeper.app" || $0.headers["accept"] == "application/json" })
  }

  @Test("An engine nobody keeps is let go, thread and all") func ends() async throws {
    weak var gone: JSEngine?
    do {
      let engine = Recordings.engine("superflex9")
      try await engine.open()
      gone = engine
    }
    #expect(try await soon { gone == nil })
  }
}

@Suite struct Scripts {
  @Test("Numbers, text and typed arrays cross whole, and a Swift error is a JavaScript one") func crossing() throws {
    let script = Script()
    let natives = try script.natives([
      "sum": { a in .numbers([try a.int32s(0).reduce(0, +), Int32(try a.doubles(1).reduce(0, +))]) },
      "none": { _ in .numbers([]) },
      "say": { a in .text(a.text(0) + "!") },
      "fail": { _ in throw ScriptError("no") },
      "hash": { a in .number(Double(a.units(0, Machine.fnv1a))) },
      "whole": { a in .number(Double(try a.int(0))) },
    ])
    let make = try #require(try script.evaluate("(n) => ({ run: (code) => String(new Function('n', code)(n)) })", name: "test.js"))
    let test = try #require(try script.call(make, with: natives))
    func run(_ code: String) throws -> String? { try script.call(test, "run", [.text(code)]) }
    // Views into the middle of a buffer, which is what the bytes' address is easy to get wrong for.
    #expect(try run("return n.sum(new Int32Array(new Int32Array([9, 1, 2, 3, 9]).buffer, 4, 3), new Float64Array([1.5, 2.5]))") == "6,4")
    #expect(try run("const a = n.sum(new Int32Array(0), new Float64Array(0)); return a instanceof Int32Array && a.length + n.none().length") == "2")
    #expect(try run("return n.say('naïve 🏈 \\u2028')") == "naïve 🏈 \u{2028}!")
    // As src/data/__tests__/host.test.ts has them.
    #expect(try run("return [n.hash(''), n.hash('foobar'), n.hash('naïve 🏈')].join()") == "2166136261,3214735720,527596192")
    #expect(try run("try { n.fail() } catch (e) { return e instanceof Error && e.message }") == "no")
    #expect(try run("try { n.sum([1], [2]) } catch (e) { return e.message }") == "argument 0 isn't the typed array it should be")
    #expect(throws: ScriptError.self) { try run("return n.whole(NaN)") }
    #expect(throws: ScriptError("plain")) { try run("throw 'plain'") }
    #expect(throws: ScriptError.self) { try script.evaluate("(", name: "broken.js") }
  }

  @Test("Promises settle before a call returns") func microtasks() throws {
    let script = Script()
    _ = try script.text(of: "var seen = ''; Promise.resolve('a').then((x) => { seen += x; return 'b' }).then((x) => { seen += x }); seen")
    #expect(try script.text(of: "seen") == "ab")
  }

  @Test("Marks kept in UserDefaults are the engine's own, by key") func defaults() throws {
    let name = "engine-tests"
    let defaults = try #require(UserDefaults(suiteName: name))
    defaults.removePersistentDomain(forName: name)
    defaults.set("another's", forKey: "other")
    let store = DefaultsStore(defaults)
    store.set("ff:a", "1")
    store.set("ff:b", "2")
    store.remove("ff:b")
    #expect(store.get("ff:a") == "1" && store.get("ff:b") == nil && store.keys() == ["ff:a"])
    defaults.removePersistentDomain(forName: name)
  }
}
#endif
