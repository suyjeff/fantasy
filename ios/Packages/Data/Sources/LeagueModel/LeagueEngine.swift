import Engine
import Slices

/// What a league needs of the engine; `JSEngine` is it, and a test has a stand-in.
public protocol LeagueEngine: LiveEngine {
  func load(_ league: LoadArg, progress: (@Sendable (String) -> Void)?) async throws -> LoadedSlice
  func readAhead(_ league: LoadArg?) async throws
  func findEspn(_ id: LeagueID) async throws -> EspnFound
  func build() async throws
  func refresh(pulled: Bool) async throws -> RefreshSlice
  func extras() async throws
  func readNews(_ players: [PlayerID]) async throws
  func readPlays() async throws
  func champions() async throws -> ChampionsSlice
  /// Keeps the league for the next launch; `quick` leaves out what would hold screens up, and says so (`JSEngine.save`).
  func save(quick: Bool) async throws -> Bool
  func ask<Arg, Slice>(_ screen: Screen<Arg, Slice>, _ arg: Arg) async throws -> Slice
  func run(_ job: Job, slice: Duration) -> AsyncThrowingStream<JobSlice, any Error>
  func setRead(_ read: ReadArg) async throws
  func grade(_ grade: GradeArg) async throws
  func sawReveal(week: Int) async throws
}

#if canImport(JavaScriptCore)
extension JSEngine: LeagueEngine {}
#endif
