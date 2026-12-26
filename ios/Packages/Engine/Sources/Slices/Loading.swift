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

/// After a refresh: nothing moved, some figures did (ask again), or the model has to be built again (`build`).
public struct RefreshSlice: Codable, Equatable, Sendable {
  public var change: Change

  public enum Change: String, Codable, Sendable, CaseIterable {
    case none, figures, model
  }
}

public struct PollSlice: Codable, Equatable, Sendable {
  public var poll: Bool
  @Nullable public var wake: Timestamp?
  public var settled: Bool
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
