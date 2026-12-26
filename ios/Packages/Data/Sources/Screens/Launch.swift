import Foundation
import Slices

/// What the app was launched with: `-user <name> -league <id>` opens a league, `-fixture <league>` a test one.
public struct Launch: Equatable, Sendable {
  public var league: LoadArg?
  public var fixture: String?
  /// `-state saved`, `loading`, `failed` or `trouble` holds a test league there.
  public var state: String?
  public var timings: Bool
  /// `-recorded` opens the app as it is, but for the network, which is recorded, and what it keeps, which is apart. `-clean`
  /// clears that first.
  public var recorded: Bool
  public var clean: Bool

  public init(_ arguments: [String] = ProcessInfo.processInfo.arguments) {
    func value(_ flag: String) -> String? {
      guard let i = arguments.firstIndex(of: flag), i + 1 < arguments.count, !arguments[i + 1].hasPrefix("-") else { return nil }
      return arguments[i + 1]
    }
    if let user = value("-user"), let id = value("-league") { league = LoadArg(username: user, leagueId: LeagueID(id)) }
    fixture = value("-fixture")
    state = value("-state")
    timings = arguments.contains("-timings")
    recorded = arguments.contains("-recorded")
    clean = arguments.contains("-clean")
  }
}

/// The league to open next time, with how it is priced.
public struct Remembered: @unchecked Sendable {
  // `UserDefaults` is documented as safe from any thread.
  private let defaults: UserDefaults
  /// Not `league`: a launch argument of that name would be read in its place.
  private static let key = "opened"
  public init(_ defaults: UserDefaults) { self.defaults = defaults }

  public var league: LoadArg? {
    get { defaults.data(forKey: Self.key).flatMap { try? JSONDecoder().decode(LoadArg.self, from: $0) } }
    nonmutating set { defaults.set(newValue.flatMap { try? JSONEncoder().encode($0) }, forKey: Self.key) }
  }
}
