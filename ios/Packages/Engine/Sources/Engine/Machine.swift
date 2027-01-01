#if canImport(JavaScriptCore)
import CryptoKit
import Foundation
import JavaScriptCore
import Kernel

/// engine.js, open in a context with bridge.js around it: the Swift functions it calls, and the ways to call it. On the
/// engine's thread only.
final class Machine {
  /// A call that answers later.
  private struct Call {
    let answer: CheckedContinuation<String, any Error>
    let progress: (@Sendable (String) -> Void)?
  }
  /// What the Swift functions keep between calls. Apart from the machine, which owns them.
  private final class Held {
    var calls: [Int: Call] = [:]
    var timers: [Int: Task<Void, Never>] = [:]
    var banks: [Int: Bank] = [:]
    var lastCall = 0
    var lastBank = 0

    func bank(_ id: Int) throws -> Bank {
      guard let bank = banks[id] else { throw ScriptError("no bank \(id): it was released, or never drawn") }
      return bank
    }
    func end(_ call: Int) -> Call? { calls.removeValue(forKey: call) }
  }

  private let script = Script()
  private let held = Held()
  private let bridge: JSObjectRef
  private let engine: JSObjectRef

  /// `before` runs ahead of everything, for a test to set the clock.
  init(_ host: EngineHost, for owner: JSEngine, before: String?) throws {
    if let before { try script.evaluate(before, name: "before.js") }
    func source(_ name: String) throws -> String {
      guard let url = Bundle.module.url(forResource: name, withExtension: "js") else { throw ScriptError("\(name).js isn't in the app") }
      return try String(contentsOf: url, encoding: .utf8)
    }
    let natives = try script.natives(Self.functions(host, held, owner))
    guard let connect = try script.evaluate(source("bridge"), name: "bridge.js"), let bridge = try script.call(connect, with: natives) else {
      throw ScriptError("bridge.js gave nothing to call")
    }
    script.hold(bridge)
    let code = try source("engine")
    try script.evaluate(code, name: "engine.js")
    guard let engine = try script.evaluate("engine", name: "engine") else { throw ScriptError("engine.js left no engine") }
    script.hold(engine)
    self.bridge = bridge
    self.engine = engine
    let areas = try host.files.map { String(decoding: try JSONEncoder().encode($0.keys.map(\.rawValue)), as: UTF8.self) }
    try script.call(bridge, "open", [host.site.map { .text($0) } ?? .nothing, areas.map { .text($0) } ?? .nothing, .text(Self.version(of: code))])
  }

  /// Another one, and what was saved under the last is let go: the kernel is the app's, so its build counts too.
  private static func version(of code: String) -> String {
    let app = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? ""
    return hex(Insecure.SHA1.hash(data: Data((app + code).utf8)))
  }

  deinit {
    for timer in held.timers.values { timer.cancel() }
  }

  /// Calls one of engine's functions.
  @discardableResult
  func call(_ name: String, _ arguments: Script.Value...) throws -> String? { try script.call(engine, name, arguments) }

  /// The same, for one that answers with JSON.
  func ask(_ name: String, _ arguments: Script.Value...) throws -> String {
    guard let answer = try script.call(engine, name, arguments) else { throw ScriptError("\(name) answered nothing") }
    return answer
  }

  /// Calls one that answers later.
  func begin(_ name: String, _ arguments: [Script.Value], progress: (@Sendable (String) -> Void)?, answer: CheckedContinuation<String, any Error>) {
    held.lastCall += 1
    let id = held.lastCall
    held.calls[id] = Call(answer: answer, progress: progress)
    do {
      try script.call(bridge, "call", [.number(Double(id)), .text(name)] + arguments)
    } catch {
      held.end(id)?.answer.resume(throwing: error)
    }
  }

  func replied(_ id: Int, _ reply: FetchReply) throws {
    var headers: [String: String] = [:]
    for (name, value) in reply.headers { headers[name.lowercased()] = value }
    let named = String(decoding: try JSONEncoder().encode(headers), as: UTF8.self)
    let body = String(decoding: reply.body, as: UTF8.self)
    try script.call(bridge, "replied", [.number(Double(id)), .number(Double(reply.status)), .text(named), .text(body)])
  }
  func refused(_ id: Int, _ why: String) throws { try script.call(bridge, "refused", [.number(Double(id)), .text(why)]) }
  func fire(_ id: Int) throws {
    held.timers[id] = nil
    try script.call(bridge, "fire", [.number(Double(id))])
  }

  /// Runs a script beside the engine; for tests.
  func evaluate(_ source: String) throws -> String { try script.text(of: source) }

  // ---------- What JavaScript calls ----------

  private static func functions(_ host: EngineHost, _ held: Held, _ owner: JSEngine) -> [String: Script.Function] {
    func store(_ name: String) throws -> any KeyStore {
      switch name {
      case "kept": return host.kept
      case "session": return host.session
      default:
        guard let files = FileArea(rawValue: name).flatMap({ host.files?[$0] }) else { throw ScriptError("no store called \(name)") }
        return files
      }
    }
    return [
      "fetch": { [weak owner, fetch = host.fetch] a in
        let id = try a.int(0)
        let headers = try JSONDecoder().decode([String: String].self, from: Data(a.text(2).utf8))
        guard let url = URL(string: a.text(1)) else { throw ScriptError("\(a.text(1)) isn't an address") }
        let request = FetchRequest(url: url, headers: headers, revalidate: a.text(3) == "no-cache")
        Task { [weak owner] in
          do {
            let reply = try await fetch(request)
            await owner?.replied(id, reply)
          } catch {
            await owner?.refused(id, error.localizedDescription)
          }
        }
        return .nothing
      },
      "wait": { [weak owner] a in
        let id = try a.int(0)
        let ms = min(a.number(1), 1e9)
        held.timers[id] = Task { [weak owner] in
          guard (try? await Task.sleep(for: .milliseconds(ms))) != nil else { return }
          await owner?.fire(id)
        }
        return .nothing
      },
      "stopWaiting": { a in
        held.timers.removeValue(forKey: try a.int(0))?.cancel()
        return .nothing
      },
      "now": { _ in .number(ProcessInfo.processInfo.systemUptime * 1000) },
      "progress": { a in
        held.calls[try a.int(0)]?.progress?(a.text(1))
        return .nothing
      },
      "done": { a in
        held.end(try a.int(0))?.answer.resume(returning: a.text(1))
        return .nothing
      },
      "failed": { a in
        held.end(try a.int(0))?.answer.resume(throwing: ScriptError(a.text(1), stack: a.text(2), isForPeople: a.text(3) == "said"))
        return .nothing
      },
      "digest": { a in
        let bytes = Data(a.text(1).utf8)
        switch a.text(0) {
        case "SHA-1": return .text(hex(Insecure.SHA1.hash(data: bytes)))
        case "SHA-256": return .text(hex(SHA256.hash(data: bytes)))
        case let other: throw ScriptError("no digest called \(other)")
        }
      },
      "hash": { a in .number(Double(a.units(0, fnv1a))) },
      "get": { a in try store(a.text(0)).get(a.text(1)).map { .text($0) } ?? .nothing },
      "set": { a in
        try store(a.text(0)).set(a.text(1), a.text(2))
        return .nothing
      },
      "remove": { a in
        try store(a.text(0)).remove(a.text(1))
        return .nothing
      },
      "keys": { a in .text(String(decoding: try JSONEncoder().encode(try store(a.text(0)).keys()), as: UTF8.self)) },

      "draw": { a in
        let bank = try Bank(run(a, 0))
        held.lastBank += 1
        held.banks[held.lastBank] = bank
        return .number(Double(held.lastBank))
      },
      "play": { a in .numbers(try held.bank(a.int(0)).play(run(a, 1), me: a.int(3))) },
      "levers": { a in .numbers(try held.bank(a.int(0)).levers(run(a, 1), me: a.int(3), sims: a.int(4))) },
      "reach": { a in .numbers(try held.bank(a.int(0)).reach(run(a, 1))) },
      "sim": { a in .numbers(try run(a, 0).sim()) },
      "release": { a in
        held.banks[try a.int(0)] = nil
        return .nothing
      },
    ]
  }

  /// `fnv1a` in src/data/host.ts.
  static func fnv1a(_ units: UnsafeBufferPointer<UInt16>) -> UInt32 { units.reduce(0x811c_9dc5) { ($0 ^ UInt32($1)) &* 0x0100_0193 } }

  /// A run, from the two typed arrays starting at argument `i`.
  private static func run(_ a: Arguments, _ i: Int) throws -> Run {
    let ints = try a.int32s(i)
    let nums = try a.doubles(i + 1)
    return try Run(ints: ints.span, nums: nums.span)
  }
  private static func hex(_ digest: some Sequence<UInt8>) -> String {
    let digits = Array("0123456789abcdef".utf8)
    return String(decoding: digest.flatMap { [digits[Int($0 >> 4)], digits[Int($0 & 15)]] }, as: UTF8.self)
  }
}
#endif
