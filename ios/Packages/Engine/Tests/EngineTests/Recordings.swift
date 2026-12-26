#if canImport(JavaScriptCore)
import Foundation
import Golden
import Slices
@testable import Engine

/// Recordings/leagues.json.deflate: every reply the golden leagues load from, written by `npm run native:recordings`.
struct Recordings: Decodable, Sendable {
  struct League: Decodable, Sendable {
    let username: String
    let leagueId: LeagueID
    /// When it was, as its clock is held.
    let at: Double
    /// Which body each address had.
    let replies: [String: Int]
  }
  struct Live: Decodable, Sendable {
    let league: LeagueID
    let week: Int
    let at: Double
    let board: String
    let schedule: String
    let stats: String
    let matchups: String

    var arg: LiveArg {
      func sent(_ text: String) -> Data { Data(text.utf8) }
      return LiveArg(
        league: league, week: week, at: Timestamp(milliseconds: at),
        board: sent(board), schedule: sent(schedule), stats: sent(stats), matchups: sent(matchups))
    }
  }
  let bodies: [String]
  let leagues: [String: League]
  let live: Live
  /// When each week's reveal unlocks, weeks 1 to 18, as Node has it.
  let gates: [Double]

  static let all: Recordings = {
    do {
      let packed = try NSData(data: Data(contentsOf: file("leagues.json.deflate")))
      return try JSONDecoder().decode(Recordings.self, from: Data(referencing: packed.decompressed(using: .zlib)))
    } catch {
      fatalError("the recordings don't read: \(error)")
    }
  }()
  /// everyScreen.ts and the reveal's gate, as a script that leaves `walk`.
  static let walk: String = {
    do { return try String(contentsOf: file("walk.js"), encoding: .utf8) } catch { fatalError("walk.js doesn't read: \(error)") }
  }()
  private static func file(_ name: String) -> URL { Bundle.module.resourceURL!.appending(path: "Recordings/\(name)") }

  /// "clears Thu" is the reader's own day, and the fixtures' reader is in New York. Before anything asks JavaScript the time.
  static let inNewYork: Void = {
    setenv("TZ", "America/New_York", 1)
    tzset()
    NSTimeZone.default = TimeZone(identifier: "America/New_York")!
  }()

  /// An engine on a league's day, its clock at `clock`, with the league's replies for a network unless given another.
  static func engine(
    _ name: String, kept: any KeyStore = MemoryStore(), fetch: EngineHost.Fetch? = nil,
    report: @escaping @Sendable (ScriptError) -> Void = { _ in }
  ) -> JSEngine {
    _ = inNewYork
    let clock = """
      var clock = \(all.leagues[name]!.at)
      { const Real = Date; globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [clock])) } static now() { return clock } } }
      """
    return JSEngine(EngineHost(kept: kept, fetch: fetch ?? { reply(name, $0) }, report: report), before: clock)
  }

  static func reply(_ league: String, _ request: FetchRequest) -> FetchReply {
    let replies = all.leagues[league]!.replies
    // The recording has some addresses as they were typed, with characters a URL encodes.
    let address = request.url.absoluteString
    guard let i = replies[address] ?? replies[address.removingPercentEncoding ?? address] else { return FetchReply(status: 404) }
    return FetchReply(status: 200, headers: ["Content-Type": "application/json"], body: Data(all.bodies[i].utf8))
  }

  static func arg(_ name: String) -> LoadArg { LoadArg(username: all.leagues[name]!.username, leagueId: all.leagues[name]!.leagueId) }
}

/// A list any thread can add to.
final class Log<Item: Sendable>: @unchecked Sendable {
  private let lock = NSLock()
  private var kept: [Item] = []
  func add(_ item: Item) { lock.withLock { kept.append(item) } }
  var items: [Item] { lock.withLock { kept } }
}
#endif
