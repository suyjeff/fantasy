import Engine
import Foundation
import Golden
import Synchronization
@testable import Client

/// A network made of replies: it counts what is asked, answers a version it has already given with 304, and can go down.
final class Wire: Sendable {
  struct State {
    var asked: [Outgoing] = []
    var out = 0
    var most = 0
    /// Bytes that came back, bodies compressed.
    var bytes = 0
    var down = false
    var answer: @Sendable (Outgoing) -> FetchReply
  }
  let state: Mutex<State>
  let delay: Duration

  init(delay: Duration = .milliseconds(1), _ answer: @escaping @Sendable (Outgoing) -> FetchReply) {
    state = Mutex(State(answer: answer))
    self.delay = delay
  }
  var asked: [Outgoing] { state.withLock { $0.asked } }
  var addresses: [String] { asked.map(\.url.absoluteString) }
  func set(_ change: (inout State) -> Void) { state.withLock { change(&$0) } }

  /// A version for a body, as an ETag.
  static func tag(_ body: Data) -> String { "W/\"\(body.count)-\(body.hashValue)\"" }

  var transport: Transport {
    { request in
      let (answer, down) = self.state.withLock {
        $0.asked.append(request)
        $0.out += 1
        $0.most = max($0.most, $0.out)
        return ($0.answer, $0.down)
      }
      defer { self.state.withLock { $0.out -= 1 } }
      try await Task.sleep(for: self.delay)
      if down { throw URLError(.notConnectedToInternet) }
      var reply = answer(request)
      let espn = request.url.host()?.hasSuffix("espn.com") == true
      if reply.status == 200, !espn {
        let tag = Self.tag(reply.body)
        reply.headers["ETag"] = tag
        if request.headers["if-none-match"] == tag { reply = FetchReply(status: 304, headers: ["ETag": tag]) }
      }
      return reply
    }
  }

  /// A folder of a test's own, gone when it ends.
  static func folder(_ use: (URL) async throws -> Void) async throws {
    let url = FileManager.default.temporaryDirectory.appending(path: "client-\(UUID().uuidString)")
    defer { try? FileManager.default.removeItem(at: url) }
    try await use(url)
  }
}
