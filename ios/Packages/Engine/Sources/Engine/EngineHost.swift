#if canImport(JavaScriptCore)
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

/// What came back, whatever its status. Throw only when nothing did.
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

/// Strings by key, read and written at once: settings and marks, not caches.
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

/// The iPhone's part in the engine (src/data/host.ts, `Host`): how it reaches the network, and where it keeps things.
public struct EngineHost: Sendable {
  public typealias Fetch = @Sendable (FetchRequest) async throws -> FetchReply

  /// Where the trimmed snapshots of Sleeper's data are; nil to read none.
  public var site: String?
  public var fetch: Fetch
  /// Settings and marks that must stick.
  public var kept: any KeyStore
  /// Marks that last until the app is closed.
  public var session: any KeyStore
  /// Told what went wrong where nobody was waiting for an answer.
  public var report: @Sendable (ScriptError) -> Void

  public init(
    site: String? = "https://ff.sujeff.com", kept: any KeyStore = DefaultsStore(), session: any KeyStore = MemoryStore(),
    fetch: @escaping Fetch = EngineHost.overURLSession, report: @escaping @Sendable (ScriptError) -> Void = { _ in }
  ) {
    self.site = site
    self.kept = kept
    self.session = session
    self.report = report
    self.fetch = fetch
  }

  /// Straight to the network, with the shared session's own cache.
  public static let overURLSession: Fetch = { request in
    var asked = URLRequest(url: request.url, cachePolicy: request.revalidate ? .reloadRevalidatingCacheData : .useProtocolCachePolicy)
    // Nothing here is signed in, and ESPN must not be sent a login it left behind.
    asked.httpShouldHandleCookies = false
    for (name, value) in request.headers { asked.setValue(value, forHTTPHeaderField: name) }
    let (body, response) = try await URLSession.shared.data(for: asked)
    guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
    var headers: [String: String] = [:]
    for (name, value) in http.allHeaderFields { headers["\(name)"] = "\(value)" }
    return FetchReply(status: http.statusCode, headers: headers, body: body)
  }
}
#endif
