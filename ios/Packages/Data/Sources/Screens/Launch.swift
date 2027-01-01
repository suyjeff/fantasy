import Engine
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
  /// `-draft` keeps the trade being built, which a test league otherwise starts without.
  public var draft: Bool
  /// `-link <address>` opens the app from a shared link.
  public var link: URL?
  /// `-then <address>` follows a second one in a test league, once the builder is up.
  public var then: URL?
  /// `-theme Mauve` opens the app in that one.
  public var theme: String?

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
    draft = arguments.contains("-draft")
    link = value("-link").flatMap { URL(string: $0) }
    then = value("-then").flatMap { URL(string: $0) }
    theme = value("-theme")
  }
}

/// The league to open next time, with how it is priced.
public struct Remembered: @unchecked Sendable {
  // `UserDefaults` is documented as safe from any thread.
  private let defaults: UserDefaults
  /// Not `league`: a launch argument of that name would be read in its place.
  private static let key = "opened"
  public init(_ defaults: UserDefaults) { self.defaults = defaults }

  /// Nil when nothing was kept. What is there but doesn't read is put aside first, under "<key>.unread": whatever is kept next
  /// would write over it, and nobody can type it in again.
  private func read<Value: Decodable>(_ key: String) -> Value? {
    guard let data = defaults.data(forKey: key) else { return nil }
    do {
      return try JSONDecoder().decode(Value.self, from: data)
    } catch {
      AppLog.problem("Something you entered didn't read", error)
      defaults.set(data, forKey: key + ".unread")
      return nil
    }
  }

  public var league: LoadArg? {
    get { read(Self.key) }
    nonmutating set { write(newValue, Self.key) }
  }
  /// The leagues in the app. One from before there could be several is the only one.
  public var leagues: SavedLeagues {
    get {
      if let kept: SavedLeagues = read("leagues") { return kept }
      var first = SavedLeagues()
      if let league { first.open(league) }
      return first
    }
    nonmutating set { write(newValue.all.isEmpty ? nil : newValue, "leagues") }
  }
  /// A trade being built, which outlives the app being closed.
  public var draft: Draft? {
    get { read("draft") }
    nonmutating set { write(newValue, "draft") }
  }
  /// Whether the phone says when the Power Rank drops.
  public var tellsReveal: Bool {
    get { defaults.bool(forKey: "tellsReveal") }
    nonmutating set { defaults.set(newValue, forKey: "tellsReveal") }
  }
  /// Whether buttons and choices are heard.
  public var sounds: Bool {
    get { !defaults.bool(forKey: "quiet") }
    nonmutating set { defaults.set(!newValue, forKey: "quiet") }
  }
  /// The theme picked, by its name.
  public var theme: String? {
    get { defaults.string(forKey: "colors") }
    nonmutating set { defaults.set(newValue, forKey: "colors") }
  }
  /// The trades set side by side, in every league.
  public var compared: [Draft] {
    get { read("compared") ?? [] }
    nonmutating set { write(newValue.isEmpty ? nil : newValue, "compared") }
  }

  private func write(_ value: (some Encodable)?, _ key: String) { defaults.set(value.flatMap { try? JSONEncoder().encode($0) }, forKey: key) }
}

/// A trade being built, and the league it is in.
public struct Draft: Codable, Equatable, Sendable {
  public var league: LeagueID
  public var team: TeamID?
  public var deal: DealArg
  public init(_ deal: DealArg, in league: SettingsSlice) { (self.league, team, self.deal) = (league.leagueId, league.team?.id, deal) }

  /// Whether they are one trade in one league, however each was put together.
  public func isSame(as other: Draft) -> Bool { league == other.league && team == other.team && deal.terms == other.deal.terms }
  /// Whether it is this league's, and your team in it is the same.
  public func belongs(to league: SettingsSlice) -> Bool { self.league == league.leagueId && team == league.team?.id }
}

extension DealArg {
  /// What moves, in no order.
  public var terms: Set<String> {
    Set(moves.map { "\($0.player) \($0.from) \($0.to)" } + faab.filter { $0.dollars > 0 }.map { "$\($0.dollars) \($0.from) \($0.to)" })
  }
}
