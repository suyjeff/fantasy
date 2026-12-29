import Foundation
import Synchronization

/// A request the engine makes. They are all plain GETs.
public struct FetchRequest: Equatable, Sendable {
  public var url: URL
  public var headers: [String: String]
  /// Ask the server whether what is kept is still current, however fresh it looks (`cache: 'no-cache'`).
  public var revalidate: Bool

  public init(url: URL, headers: [String: String] = [:], revalidate: Bool = false) {
    self.url = url
    self.headers = headers
    self.revalidate = revalidate
  }
}

/// What came back, whatever its status. A fetch throws only when nothing did.
public struct FetchReply: Equatable, Sendable {
  public var status: Int
  public var headers: [String: String]
  public var body: Data

  public init(status: Int, headers: [String: String] = [:], body: Data = Data()) {
    self.status = status
    self.headers = headers
    self.body = body
  }
}

/// Something JavaScript threw.
public struct ScriptError: LocalizedError, Equatable, Sendable {
  public var message: String
  /// Where, by engine.js's own short names.
  public var stack: String?

  public init(_ message: String, stack: String? = nil) {
    self.message = message
    self.stack = stack
  }
  public var errorDescription: String? { message }

  /// What the engine throws for whoever reads it. Anything else is an address, a status or a slip of ours.
  fileprivate var isForPeople: Bool {
    ["No ESPN league ", "Sleeper user ", "No NFL leagues found"].contains(where: message.hasPrefix) || message.contains(" is private. ") || message.contains(" is probably private. ") || message.contains(" has no teams yet")
  }
}

extension Error {
  /// What to say about it: its own words where they are written for people, and otherwise these.
  public func said(or words: String) -> String {
    if let script = self as? ScriptError { return script.isForPeople ? script.message : words }
    return (self as? LocalizedError)?.errorDescription ?? words
  }
}

/// Strings by key, read and written at once.
public protocol KeyStore: Sendable {
  func get(_ key: String) -> String?
  func set(_ key: String, _ value: String)
  func remove(_ key: String)
  func keys() -> [String]
}

/// Lasts until the app is closed.
public final class MemoryStore: KeyStore {
  private let kept = Mutex<[String: String]>([:])

  public init() {}
  public func get(_ key: String) -> String? { kept.withLock { $0[key] } }
  public func set(_ key: String, _ value: String) { kept.withLock { $0[key] = value } }
  public func remove(_ key: String) { kept.withLock { $0[key] = nil } }
  public func keys() -> [String] { kept.withLock { Array($0.keys) } }
}

/// `UserDefaults`, one entry a key. Unchecked only because it is documented as safe from any thread, whatever the SDK says.
public final class DefaultsStore: KeyStore, @unchecked Sendable {
  private let defaults: UserDefaults
  private let prefix = "engine."

  public init(_ defaults: UserDefaults = .standard) { self.defaults = defaults }
  public func get(_ key: String) -> String? { defaults.string(forKey: prefix + key) }
  public func set(_ key: String, _ value: String) { defaults.set(value, forKey: prefix + key) }
  public func remove(_ key: String) { defaults.removeObject(forKey: prefix + key) }
  public func keys() -> [String] {
    defaults.dictionaryRepresentation().keys.filter { $0.hasPrefix(prefix) }.map { String($0.dropFirst(prefix.count)) }
  }
}

/// A cache's own part of the files (src/data/host.ts, `FileArea`).
public enum FileArea: String, Codable, Sendable, CaseIterable {
  /// Every reply the engine has read, cut to what it uses, with when it was read and how long it keeps.
  case replies
  /// The league as it was last open (src/data/savedLeague.ts).
  case leagues
  /// What the model made of it (src/engine/engineCache.ts).
  case builds
}

/// The iPhone's part in the engine (src/data/host.ts, `Host`): how it reaches the network, and where it keeps things.
public struct EngineHost: Sendable {
  public typealias Fetch = @Sendable (FetchRequest) async throws -> FetchReply

  /// Where the trimmed snapshots of Sleeper's data are; nil to read none.
  public var site: String?
  /// The app's one network client (Packages/Data, `Client`).
  public var fetch: Fetch
  /// Settings and marks that must stick.
  public var kept: any KeyStore
  /// Marks that last until the app is closed.
  public var session: any KeyStore
  /// Where the caches keep what they hold, a store for each; nil to keep nothing past this run.
  public var files: [FileArea: any KeyStore]?
  /// Told what went wrong where nobody was waiting for an answer.
  public var report: @Sendable (ScriptError) -> Void

  public init(
    site: String? = "https://ff.sujeff.com", kept: any KeyStore = DefaultsStore(), session: any KeyStore = MemoryStore(),
    files: [FileArea: any KeyStore]? = nil, fetch: @escaping Fetch, report: @escaping @Sendable (ScriptError) -> Void = { _ in }
  ) {
    self.site = site
    self.kept = kept
    self.session = session
    self.files = files
    self.report = report
    self.fetch = fetch
  }
}
