import Engine
import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// A request as it goes out.
public struct Outgoing: Hashable, Sendable {
  public var url: URL
  public var headers: [String: String]
  /// What to post; nil for a GET.
  public var body: Data?
}

/// Sends one request and waits for what comes back, whatever its status; throws when nothing does. A test's answers from a
/// recording.
public typealias Transport = @Sendable (Outgoing) async throws -> FetchReply

public enum Network {
  /// The real one. It keeps nothing: `Client` does that, and nothing here is signed in, so no cookie is sent or saved.
  public static let transport: Transport = {
    let setup = URLSessionConfiguration.ephemeral
    setup.urlCache = nil
    setup.httpCookieStorage = nil
    setup.httpShouldSetCookies = false
    setup.httpMaximumConnectionsPerHost = Client.most
    setup.timeoutIntervalForRequest = 20
    setup.timeoutIntervalForResource = 60
    let session = URLSession(configuration: setup)
    return { request in
      var asked = URLRequest(url: request.url)
      for (name, value) in request.headers { asked.setValue(value, forHTTPHeaderField: name) }
      if let body = request.body {
        asked.httpMethod = "POST"
        asked.httpBody = body
      }
      let (body, response) = try await session.data(for: asked)
      guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
      var headers: [String: String] = [:]
      for (name, value) in http.allHeaderFields { headers["\(name)"] = "\(value)" }
      return FetchReply(status: http.statusCode, headers: headers, body: body)
    }
  }()
}
