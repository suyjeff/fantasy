import Foundation
#if canImport(os)
import os
#endif

/// Notes what went wrong where the app carries on without a word, for whoever reads the phone's log in Console. What the error
/// says of itself can hold a league's number or a username, so Console shows that part only with a debugger attached.
public enum AppLog {
  #if canImport(os)
  private static let logger = Logger(subsystem: Bundle.main.bundleIdentifier ?? "ceeemcee", category: "league")
  #endif

  public static func problem(_ what: StaticString, _ error: any Error) {
    if error is CancellationError { return }
    #if canImport(os)
    let kind = String(describing: type(of: error))
    logger.error("\(what, privacy: .public): \(kind, privacy: .public) \(String(describing: error))")
    #endif
  }
}
