import Foundation

public struct LoadedSlice: Codable, Equatable, Sendable {
  public var leagueId: LeagueID
  public var league: String
  public var season: String
  public var week: Int
  public var teams: [TeamName]
  @Nullable public var me: TeamID?
  public var warnings: [String]
  /// When what it was read from was: now, or as old as the oldest of its own copies.
  public var at: Timestamp
  /// It and its build are the last visit's, and `build` has nothing to work out.
  public var saved: Bool
}

public struct TeamName: Codable, Equatable, Sendable, Identifiable {
  public var id: TeamID
  public var name: String
  public var owner: String
}

/// A public ESPN league, and the teams to pick yours from.
public struct EspnFound: Codable, Equatable, Sendable {
  public var id: LeagueID
  public var league: String
  /// The season the teams are from.
  public var season: String
  /// The season it hasn't started on ESPN yet, when these are the last one's teams.
  @Nullable public var renews: String?
  public var teams: [Team]

  public struct Team: Codable, Equatable, Sendable, Identifiable {
    public var id: TeamID
    public var name: String
    public var owner: String
    @Nullable public var logo: String?
  }
}

/// After a refresh: nothing moved, some figures did (ask again), or the model has to be built again (`build`).
public struct RefreshSlice: Codable, Equatable, Sendable {
  public var change: Change
  /// When the oldest of the league's own that couldn't be read this time was last read; nil when all of it was.
  @Nullable public var unread: Timestamp?
  /// When the oldest of what the week rests on was read; nil when nothing says.
  @Nullable public var at: Timestamp?

  public init(change: Change, unread: Timestamp?, at: Timestamp? = nil) {
    (self.change, _unread, _at) = (change, Nullable(wrappedValue: unread), Nullable(wrappedValue: at))
  }

  public enum Change: String, Codable, Sendable, CaseIterable {
    case none, figures, model
  }
}

public struct PollSlice: Codable, Equatable, Sendable {
  public var poll: Bool
  @Nullable public var wake: Timestamp?
  public var settled: Bool
  /// Where a round of replies is read from; nil out of season.
  @Nullable public var from: LiveFrom?

  public init(poll: Bool, wake: Timestamp?, settled: Bool, from: LiveFrom?) {
    (self.poll, self.settled) = (poll, settled)
    (_wake, _from) = (Nullable(wrappedValue: wake), Nullable(wrappedValue: from))
  }
}

/// The league and week to say they are for, and each reply's address. Until the week's first game day only the scoreboard has
/// anything to say, so the others are nil, and an ESPN league's matchups always are.
public struct LiveFrom: Codable, Equatable, Sendable {
  public var league: LeagueID
  public var week: Int
  public var board: URL
  @Nullable public var schedule: URL?
  @Nullable public var stats: URL?
  @Nullable public var matchups: URL?
  /// Milliseconds between rounds, and the least there may be.
  public var every: Double
  public var gap: Double

  public init(league: LeagueID, week: Int, board: URL, schedule: URL?, stats: URL?, matchups: URL?, every: Double, gap: Double) {
    (self.league, self.week, self.board, self.every, self.gap) = (league, week, board, every, gap)
    (_schedule, _stats, _matchups) = (Nullable(wrappedValue: schedule), Nullable(wrappedValue: stats), Nullable(wrappedValue: matchups))
  }
}

public enum JobKind: String, Codable, Sendable, CaseIterable {
  case season, trades, whatIf, levers, paths, leverage, revealOdds
}

/// Where a job stands. `changed`: there is more to show than at the last step, so ask its screens again.
public struct JobSlice: Codable, Equatable, Sendable {
  public var id: JobID
  public var state: State
  public var changed: Bool
  public var screens: [ScreenName]
  @Nullable public var error: String?

  public enum State: String, Codable, Sendable, CaseIterable {
    case running, done, cancelled, failed
  }
}
