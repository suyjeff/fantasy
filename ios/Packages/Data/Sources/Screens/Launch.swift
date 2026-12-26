import Foundation
import Slices

/// What the app was launched with: `-user <name> -league <id>` opens a league, `-fixture <league>` a test one.
public struct Launch: Equatable, Sendable {
  public var league: LoadArg?
  public var fixture: String?
  /// `-state saved`, `loading`, `failed` or `trouble` holds a test league there.
  public var state: String?
  public var timings: Bool

  public init(_ arguments: [String] = ProcessInfo.processInfo.arguments) {
    func value(_ flag: String) -> String? {
      guard let i = arguments.firstIndex(of: flag), i + 1 < arguments.count, !arguments[i + 1].hasPrefix("-") else { return nil }
      return arguments[i + 1]
    }
    if let user = value("-user"), let id = value("-league") { league = LoadArg(username: user, leagueId: LeagueID(id)) }
    fixture = value("-fixture")
    state = value("-state")
    timings = arguments.contains("-timings")
  }
}

/// The league to open next time.
public struct Remembered: @unchecked Sendable {
  // `UserDefaults` is documented as safe from any thread.
  private let defaults: UserDefaults
  public init(_ defaults: UserDefaults = .standard) { self.defaults = defaults }

  public var league: LoadArg? {
    get {
      guard let user = defaults.string(forKey: "username"), let id = defaults.string(forKey: "leagueId"), !user.isEmpty, !id.isEmpty else { return nil }
      return LoadArg(username: user, leagueId: LeagueID(id))
    }
    nonmutating set {
      defaults.set(newValue?.username, forKey: "username")
      defaults.set(newValue?.leagueId?.rawValue, forKey: "leagueId")
    }
  }
}
