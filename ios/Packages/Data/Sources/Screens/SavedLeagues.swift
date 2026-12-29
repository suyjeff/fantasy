import Slices

extension LoadArg {
  /// Which league, in which season: the same however it is priced.
  public var place: String { "\(provider.rawValue):\(leagueId?.rawValue ?? ""):\(teamId?.rawValue ?? ""):\(username ?? ""):\(season ?? "")" }
}

/// A league that has been added to the app: which it is and who you are in it, with no season and no pricing, which are the same
/// for all of them.
public struct SavedLeague: Codable, Equatable, Sendable, Identifiable {
  public var arg: LoadArg
  /// Nil until it has been read, for one that came without: from a link, or a version that kept no names.
  public var name: String?

  public init(_ arg: LoadArg, name: String? = nil) {
    self.arg = LoadArg(provider: arg.provider, username: arg.username, leagueId: arg.leagueId.map { Self.number($0, on: arg.provider) }, teamId: arg.teamId)
    self.name = name
  }
  /// The number a league is opened by. What has been read calls ESPN's "espn:44", so that it is no league of Sleeper's.
  static func number(_ id: LeagueID, on provider: Provider) -> LeagueID {
    provider == .espn && id.rawValue.hasPrefix("espn:") ? LeagueID(String(id.rawValue.dropFirst(5))) : id
  }
  /// Whether it is what a league that has been read, or a link to one, goes by.
  func goes(by id: LeagueID) -> Bool { arg.leagueId.map { (arg.provider == .espn ? "espn:" : "") + $0.rawValue } == id.rawValue }
  public var id: String { "\(arg.provider.rawValue):\(arg.leagueId?.rawValue ?? "")" }
  public var title: String { name ?? "Your League" }
  /// Whose leagues it is among, or where it is.
  public var from: String { arg.provider == .espn ? "ESPN" : arg.username.map { "Sleeper, @\($0)" } ?? "Sleeper" }
}

/// The leagues in the app, in the order they were added, and the one that is open.
public struct SavedLeagues: Codable, Equatable, Sendable {
  public private(set) var all: [SavedLeague] = []
  public private(set) var openID: String?

  public init() {}

  public var open: SavedLeague? { all.first { $0.id == openID } }
  public func has(_ arg: LoadArg) -> Bool { all.contains { $0.id == SavedLeague(arg).id } }

  /// One that is there already keeps its place, and is yours as it is now.
  public mutating func add(_ arg: LoadArg, name: String? = nil) {
    let new = SavedLeague(arg, name: name)
    if let i = all.firstIndex(where: { $0.id == new.id }) { all[i] = SavedLeague(arg, name: name ?? all[i].name) } else { all.append(new) }
  }
  /// Opens a league of this season, which adds it. An earlier season is one of the league that is open.
  public mutating func open(_ arg: LoadArg, name: String? = nil) {
    guard arg.season == nil, arg.leagueId != nil else { return }
    add(arg, name: name)
    openID = SavedLeague(arg).id
  }
  /// Not the open one, which would leave nothing on screen.
  public mutating func remove(_ id: String) { if id != openID { all.removeAll { $0.id == id } } }
  /// What the open one turned out to be: its name, and its number, which is a new one each season on Sleeper.
  public mutating func read(_ league: SettingsSlice) {
    guard let i = all.firstIndex(where: { $0.id == openID }) else { return }
    var arg = all[i].arg
    arg.leagueId = league.leagueId
    var new = SavedLeague(arg)
    guard new.id == openID || !all.contains(where: { $0.id == new.id }) else { return }
    new.name = league.league
    (all[i], openID) = (new, new.id)
  }
  /// What to open next time for what was opened this time: the same, by the number the open one has now.
  public func again(_ last: LoadArg) -> LoadArg {
    guard last.season == nil, let open, open.arg.provider == last.provider else { return last }
    var next = last
    next.leagueId = open.arg.leagueId
    return next
  }
}
