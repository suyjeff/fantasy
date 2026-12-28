import Engine
import Foundation
import Slices

/// Recordings/leagues.json.deflate: every reply the golden leagues load from, written by `npm run native:recordings`.
public struct Recordings: Decodable, Sendable {
  public struct League: Decodable, Sendable {
    public let username: String
    public let leagueId: LeagueID
    /// When it was, as its clock is held.
    public let at: Double
    /// Which body each address had.
    public let replies: [String: Int]
  }
  public struct Live: Decodable, Sendable {
    public let league: LeagueID
    public let week: Int
    public let at: Double
    public let board: String
    public let schedule: String
    public let stats: String
    public let matchups: String
    /// ESPN's summaries of its games by address, made up (src/native/__tests__/plays13.ts).
    public let plays: [String: String]

    public var arg: LiveArg {
      func sent(_ text: String) -> Data { Data(text.utf8) }
      return LiveArg(
        league: league, week: week, at: Timestamp(milliseconds: at),
        board: sent(board), schedule: sent(schedule), stats: sent(stats), matchups: sent(matchups))
    }
  }
  /// The week 13 league's Sunday, made up (src/native/__tests__/live13.ts, `gameDay`).
  public struct Day: Decodable, Sendable {
    public struct Frame: Decodable, Sendable {
      /// When the servers began to say this.
      public let at: Double
      public let board: String
      public let schedule: String
      public let stats: String
      public let matchups: String
    }
    public struct Correction: Decodable, Sendable {
      public let player: PlayerID
      /// The first frame without the points.
      public let frame: Int
    }
    public let frames: [Frame]
    public let corrections: [Correction]
  }
  /// The week 13 league as a public ESPN one (scripts/golden/espn.ts): what ESPN answers, by address.
  public struct Espn: Decodable, Sendable {
    public let league: LeagueID
    public let team: TeamID
    public let replies: [String: String]
  }
  public let bodies: [String]
  public let leagues: [String: League]
  public let live: Live
  /// When each week's reveal unlocks, weeks 1 to 18, as Node has it.
  public let gates: [Double]

  public static let all: Recordings = read("leagues.json.deflate")
  /// The site's /data/ by path, as published an hour before wk13 was read.
  public static let site: [String: String] = read("site.json.deflate")
  public static let day: Day = read("gameday.json.deflate")
  public static let espn: Espn = read("espn.json.deflate")
  /// everyScreen.ts and the reveal's gate, as a script that leaves `walk`.
  public static let walk: String = {
    do { return try String(contentsOf: file("walk.js"), encoding: .utf8) } catch { fatalError("walk.js doesn't read: \(error)") }
  }()

  /// The app's own copy, in a build that has one (the "Copy the test leagues" phase of CeeEmCee.xcodeproj). Otherwise read
  /// where they lie, as ios/Fixtures are.
  private static func file(_ name: String) -> URL {
    if let copy = Bundle.main.url(forResource: name, withExtension: nil) { return copy }
    return URL(filePath: #filePath).deletingLastPathComponent().appending(path: "Recordings/\(name)")
  }
  static func read<T: Decodable>(_ name: String) -> T {
    do { return try JSONDecoder().decode(T.self, from: inflated(file(name))) } catch { fatalError("\(name) doesn't read: \(error)") }
  }
  private static func inflated(_ file: URL) throws -> Data {
    #if os(Linux)
    try python("sys.stdout.buffer.write(zlib.decompress(open(sys.argv[1], 'rb').read(), -15))", file)
    #else
    try Data(referencing: NSData(data: Data(contentsOf: file)).decompressed(using: .zlib))
    #endif
  }
  /// Bytes a body takes to send, as a server compresses it.
  public static func sent(_ body: Data) throws -> Int {
    #if os(Linux)
    let file = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
    try body.write(to: file)
    defer { try? FileManager.default.removeItem(at: file) }
    return Int(String(decoding: try python("print(len(zlib.compress(open(sys.argv[1], 'rb').read(), 6)), end='')", file), as: UTF8.self))!
    #else
    try NSData(data: body).compressed(using: .zlib).length
    #endif
  }
  #if os(Linux)
  /// Foundation has no zlib here.
  private static func python(_ script: String, _ file: URL) throws -> Data {
    let python = Process()
    let out = Pipe()
    python.executableURL = URL(filePath: "/usr/bin/env")
    python.arguments = ["python3", "-c", "import sys, zlib; \(script)", file.path(percentEncoded: false)]
    python.standardOutput = out
    try python.run()
    let text = try out.fileHandleForReading.readToEnd() ?? Data()
    python.waitUntilExit()
    return text
  }
  #endif

  /// "clears Thu" is the reader's own day, and the fixtures' reader is in New York. Before anything asks JavaScript the time.
  public static let inNewYork: Void = {
    setenv("TZ", "America/New_York", 1)
    tzset()
    NSTimeZone.default = TimeZone(identifier: "America/New_York")!
  }()

  /// A script to run before the engine's: its clock stands at `at`, and `clock = …` moves it.
  public static func clock(_ at: Double) -> String {
    _ = inNewYork
    return """
      var clock = \(at)
      { const Real = Date; globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [clock])) } static now() { return clock } } }
      """
  }

  public static func reply(_ league: String, _ request: FetchRequest) -> FetchReply {
    let replies = all.leagues[league]!.replies
    // The recording has some addresses as they were typed, with characters a URL encodes.
    let address = request.url.absoluteString
    if let plays = all.live.plays[address] { return FetchReply(status: 200, headers: ["Content-Type": "application/json"], body: Data(plays.utf8)) }
    guard let i = replies[address] ?? replies[address.removingPercentEncoding ?? address] else { return FetchReply(status: 404) }
    return FetchReply(status: 200, headers: ["Content-Type": "application/json"], body: Data(all.bodies[i].utf8))
  }

  public static func arg(_ name: String) -> LoadArg { LoadArg(username: all.leagues[name]!.username, leagueId: all.leagues[name]!.leagueId) }
}

#if canImport(JavaScriptCore)
extension Recordings {
  /// An engine on a league's day with its recording for a network, keeping nothing. Its clock stands still until `set`.
  /// `edit` changes what the network says.
  public static func engine(on name: String, at: Double? = nil, edit: @escaping @Sendable (URL, FetchReply) -> FetchReply = { $1 }) -> JSEngine {
    JSEngine(EngineHost(kept: MemoryStore(), fetch: { edit($0.url, reply(name, $0)) }), before: clock(at ?? all.leagues[name]!.at))
  }
  /// One on week 13's day that lives in `host`, as the app's does.
  public static func engine(in host: EngineHost) -> JSEngine { JSEngine(host, before: clock(all.leagues["wk13"]!.at)) }
  public static func set(_ engine: JSEngine, to at: Double) async throws { _ = try await engine.evaluate("clock = \(at)") }
}
#endif

/// A list any thread can add to.
public final class Log<Item: Sendable>: @unchecked Sendable {
  private let lock = NSLock()
  private var kept: [Item] = []
  public init() {}
  public func add(_ item: Item) { lock.withLock { kept.append(item) } }
  public var items: [Item] { lock.withLock { kept } }
}
