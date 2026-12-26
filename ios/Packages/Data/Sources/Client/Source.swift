import Foundation

/// Who a request goes to, and what each of them asks of us. How long a reply stays good is not here: the engine's own cache
/// knows (src/data/sleeper.ts), and asks only for what is due.
enum Source: Hashable, Sendable {
  /// Sleeper's API: public, and it asks for under a thousand calls a minute.
  case sleeper
  /// This app's site: Sleeper's heavy payloads, already cut (src/data/snapshots.ts).
  case site
  /// ESPN's scoreboard, news and leagues.
  case espn
  /// The mirror of the expert rankings, on GitHub.
  case rankings
  /// Our worker (workers/grades), which answers only the site and the app.
  case worker
  case other

  /// Whether a reply is worth keeping past its use.
  enum Keeping {
    case never
    /// Kept to ask whether it still stands: an unchanged one comes back as a few hundred bytes. Only where the server marks its
    /// replies with a version or a date; ESPN doesn't.
    case checked
    /// Its address names its contents, so it is never asked for twice.
    case forGood
  }

  func keeping(_ url: URL) -> Keeping {
    switch self {
    case .worker: .never
    case .site where Self.hash(url) != nil: .forGood
    case .sleeper, .site, .espn, .rankings, .other: .checked
    }
  }

  /// The SHA-1 a snapshot's address gives for its contents (src/data/snapshots.ts).
  static func hash(_ url: URL) -> String? {
    guard let query = url.query(), query.hasPrefix("h=") else { return nil }
    return String(query.dropFirst(2))
  }

  /// Sent with every request to it. Nothing here says who is asking.
  var headers: [String: String] {
    // The worker turns away whoever has neither the site's origin nor this (workers/grades/src/common.ts).
    self == .worker ? ["x-ceeemcee-app": "ios"] : [:]
  }

  init(_ url: URL, site: URL?, worker: URL?) {
    guard let host = url.host(), url.scheme == "https" else { self = .other; return }
    switch host {
    case worker?.host(): self = .worker
    case site?.host(): self = .site
    case "api.sleeper.app": self = .sleeper
    case "raw.githubusercontent.com": self = .rankings
    case _ where host.hasSuffix(".espn.com"): self = .espn
    default: self = .other
    }
  }
}
