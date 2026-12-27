/// A number and how it reads: { n: 0.874, text: '87%' }. `n` is nil where there is none ('–').
public struct Figure: Codable, Equatable, Sendable {
  @Nullable public var n: Double?
  public var text: String
}

public enum Tone: String, Codable, Sendable, CaseIterable {
  case pos, neg, warn, accent, neutral
}

/// A run of a sentence; one that names a player or a team opens his or its tray.
public struct Part: Codable, Equatable, Sendable {
  public var text: String
  @Nullable public var player: PlayerID?
  @Nullable public var team: TeamID?
}

/// One line of a case for something.
public struct ReasonLine: Codable, Equatable, Sendable {
  public var tone: Tone
  @Nullable public var label: String?
  public var text: String
}

public struct PlayerRef: Codable, Equatable, Sendable, Identifiable {
  public var id: PlayerID
  public var name: String
  /// Surname, for a tight row.
  public var short: String
  public var pos: String
  /// NFL team, or nil off every roster.
  @Nullable public var nfl: String?
  /// ESPN's id for him, for their headshot; nil for a player they have none for.
  @Nullable public var espnId: String?
  /// "Q", "OUT", "IR".
  @Nullable public var injury: String?
  /// The designation rules him out.
  public var out: Bool
  /// A team defense: "it", not "he".
  public var unit: Bool
}

public struct TeamRef: Codable, Equatable, Sendable, Identifiable {
  public var id: TeamID
  public var name: String
  public var owner: String
  @Nullable public var avatar: String?
  public var mine: Bool
}

/// A score or a projection: which of the two it is, and how it is drawn. Banked: over, with more still to come.
public enum ScoreKind: String, Codable, Sendable, CaseIterable {
  case proj, live, final, banked
}

public struct Score: Codable, Equatable, Sendable {
  public var kind: ScoreKind
  public var value: Figure
}

/// What the reveal still holds back: which week, and when it drops. Rankings are absent while this is there.
public struct Hold: Codable, Equatable, Sendable {
  public var week: Int
  public var at: Timestamp
  public var drops: String
  @Nullable public var `in`: String?
}

/// A projection as ours, and Sleeper's beside it.
public struct Projection: Codable, Equatable, Sendable {
  public var ours: Figure
  public var sleeper: Figure
}

public enum GameResult: String, Codable, Sendable, CaseIterable {
  case win = "W", loss = "L", tie = "T"
}

/// "Champion", "3rd".
public struct Place: Codable, Equatable, Sendable {
  public var place: String
  public var team: TeamRef
}

public struct NextGame: Codable, Equatable, Sendable {
  public var week: Int
  public var opponent: TeamRef
  public var win: Figure
}

/// Which of a lineup’s ends to play for.
public enum Lean: String, Codable, Sendable, CaseIterable {
  case floor, ceiling
}

/// One player against another, or sets of them.
public enum StartSitMode: String, Codable, Sendable, CaseIterable {
  case players, combos
}

public enum FreeAgentSort: String, Codable, Sendable, CaseIterable {
  case week, value, trend, gain
}

public enum TradeSort: String, Codable, Sendable, CaseIterable {
  case mine, likely, balanced
}

/// Work a screen can show once its job has run: nothing to work out, not run yet, or in.
public enum WorkState: String, Codable, Sendable, CaseIterable {
  case none, wanted, done
}

public enum Luck: String, Codable, Sendable, CaseIterable {
  case calm, normal, chaos
}

public enum Ownership: String, Codable, Sendable, CaseIterable {
  case mine, team, waivers, freeAgent = "fa"
}

public enum PlayersBasis: String, Codable, Sendable, CaseIterable {
  case ahead, toDate = "todate"
}

public enum OwnFilter: String, Codable, Sendable, CaseIterable {
  case all, available, rostered, mine
}

/// How long a read on a player lasts.
public enum ReadScope: String, Codable, Sendable, CaseIterable {
  case week, season
}

public enum Provider: String, Codable, Sendable, CaseIterable {
  case sleeper, espn
}

/// The weeks players are priced over.
public enum Horizon: String, Codable, Sendable, CaseIterable {
  case nextSix = "next6", regular, playoffs
}
