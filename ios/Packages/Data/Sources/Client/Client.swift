import Engine
import Foundation

/// Every request the app makes goes through here: the engine's (`fetch`), the live week's, and what goes to our worker. It
/// sends a server at most thirty-two at once, shares one that is already on its way, asks a server only whether a reply it has still stands,
/// and leaves one that says "too many" alone for as long as it says.
public actor Client {
  /// Requests out at once to one server. They share a connection, so what more of them cost is only their server's patience, and
  /// a first launch has a hundred to make.
  public static let most = 32
  /// A kept reply nobody has asked for in this long is let go.
  static let kept: TimeInterval = 14 * 24 * 3600

  /// A request on its way, and how many are waiting for it.
  private struct Shared {
    var id: Int
    var task: Task<FetchReply, any Error>
    var waiting = 0
  }

  private let folder: Folder?
  private let site: URL?
  private let worker: URL?
  private let send: Transport
  private let now: @Sendable () -> Date
  private var shared: [URL: Shared] = [:]
  private var count = 0
  /// Requests out, and those waiting for their turn, by server.
  private var out: [String: Int] = [:]
  private var queues: [String: [CheckedContinuation<Void, Never>]] = [:]
  /// Who asked to be left alone, and until when.
  private var resting: [Source: Date] = [:]

  /// Keeps replies in `folder`; nil keeps none. `worker` is where grades and the Assistant's requests go.
  public init(
    folder: URL?, site: URL? = URL(string: "https://ff.sujeff.com"), worker: URL? = nil,
    transport: @escaping Transport = Network.transport, now: @escaping @Sendable () -> Date = { Date() }
  ) {
    self.folder = folder.map { Folder($0) }
    self.site = site
    self.worker = worker
    send = transport
    self.now = now
  }

  /// What the engine reads the network with.
  public nonisolated var fetch: EngineHost.Fetch { { try await self.get($0) } }

  /// Any status is a reply. A caller that is cancelled stops waiting for it, and one nobody waits for is dropped.
  public func get(_ request: FetchRequest) async throws -> FetchReply {
    let url = request.url
    if shared[url] == nil {
      count += 1
      let id = count
      let task = Task {
        defer { if self.shared[url]?.id == id { self.shared[url] = nil } }
        return try await self.ask(request)
      }
      shared[url] = Shared(id: id, task: task)
    }
    shared[url]!.waiting += 1
    let (id, task) = (shared[url]!.id, shared[url]!.task)
    return try await withTaskCancellationHandler {
      try await task.value
    } onCancel: {
      Task { await self.leave(url, id) }
    }
  }
  public func get(_ url: URL) async throws -> FetchReply { try await get(FetchRequest(url: url)) }

  /// Posts JSON to our worker.
  public func post(_ json: Data, to path: String) async throws -> FetchReply {
    guard let worker else { throw URLError(.unsupportedURL) }
    var headers = Self.headers(for: .worker)
    headers["content-type"] = "application/json"
    return try await sent(Outgoing(url: worker.appending(path: path), headers: headers, body: json), to: .worker)
  }

  /// Lets go of replies nobody has asked for in a while.
  public nonisolated func tidy() async { await prune(before: now().addingTimeInterval(-Self.kept)) }
  @concurrent private nonisolated func prune(before date: Date) async { folder?.prune(before: date) }

  // ---------- One request ----------

  /// What is kept with a reply.
  private struct Mark: Codable {
    var etag: String?
    var modified: String?
    var type: String?
  }

  private func ask(_ request: FetchRequest) async throws -> FetchReply {
    let source = Source(request.url, site: site, worker: worker)
    let keeping = source.keeping(request.url)
    let name = request.url.absoluteString
    var headers = Self.headers(for: source).merging(request.headers) { ours, _ in ours }
    let had = keeping == .never ? nil : await read(name)
    if let had {
      if keeping == .forGood { return had.reply }
      headers["if-none-match"] = had.mark.etag
      headers["if-modified-since"] = had.mark.modified
    }
    let reply = try await sent(Outgoing(url: request.url, headers: headers), to: source)
    if reply.status == 304, let had {
      await touch(name)
      return had.reply
    }
    guard reply.status == 200, keeping != .never else { return reply }
    let given = Dictionary(reply.headers.map { ($0.key.lowercased(), $0.value) }) { first, _ in first }
    let mark = Mark(etag: given["etag"], modified: given["last-modified"], type: given["content-type"])
    // One that is never asked for again has to be what its address names: a deploy can have replaced the file since.
    if keeping == .forGood { guard await digest(reply.body) == Source.hash(request.url) else { return reply } }
    if keeping == .forGood || mark.etag != nil || mark.modified != nil { await write(name, mark, reply.body) }
    return reply
  }

  /// Once it is this request's turn.
  private func sent(_ request: Outgoing, to source: Source) async throws -> FetchReply {
    let server = request.url.host() ?? ""
    if out[server, default: 0] < Self.most { out[server, default: 0] += 1 } else { await withCheckedContinuation { queues[server, default: []].append($0) } }
    // The place goes straight to whoever is next.
    defer { if queues[server, default: []].isEmpty { out[server, default: 0] -= 1 } else { queues[server]!.removeFirst().resume() } }
    try Task.checkCancellation()
    if let until = resting[source], until > now() { return FetchReply(status: 429) }
    let reply = try await send(request)
    if reply.status == 429 || reply.status == 503 {
      let asked = reply.headers.first { $0.key.lowercased() == "retry-after" }.flatMap { TimeInterval($0.value) }
      if let wait = asked ?? (reply.status == 429 ? 30 : nil) { resting[source] = now().addingTimeInterval(min(max(wait, 1), 600)) }
    }
    return reply
  }

  private func leave(_ url: URL, _ id: Int) {
    guard shared[url]?.id == id else { return }
    shared[url]!.waiting -= 1
    if shared[url]!.waiting == 0 {
      shared[url]!.task.cancel()
      // Whoever asks next starts again.
      shared[url] = nil
    }
  }

  private static func headers(for source: Source) -> [String: String] {
    source.headers.merging(["user-agent": "CeeEmCee for iPhone"]) { own, _ in own }
  }

  // ---------- What is kept, read and written off the actor ----------

  @concurrent private nonisolated func read(_ name: String) async -> (reply: FetchReply, mark: Mark)? {
    guard let entry = folder?.read(name), let mark = try? JSONDecoder().decode(Mark.self, from: entry.head) else { return nil }
    let headers = ["content-type": mark.type, "etag": mark.etag].compactMapValues { $0 }
    return (FetchReply(status: 200, headers: headers, body: entry.body), mark)
  }
  @concurrent private nonisolated func write(_ name: String, _ mark: Mark, _ body: Data) async {
    guard let head = try? JSONEncoder().encode(mark) else { return }
    // Failed, the one before stays, with its own mark to check it by.
    do { try folder?.write(name, head: head, body: body) } catch { AppLog.problem("A reply wasn't kept", error) }
  }
  @concurrent private nonisolated func digest(_ body: Data) async -> String { sha1(body) }
  @concurrent private nonisolated func touch(_ name: String) async { folder?.touch(name) }
}
