import Engine
import Foundation
import Slices

/// Someone's leagues this season, or last season's until there are any, from their Sleeper username.
public struct Finder: Sendable {
  public struct Found: Decodable, Identifiable, Hashable, Sendable {
    public var id: String
    public var name: String
    public var teams: Int

    private enum CodingKeys: String, CodingKey { case id = "league_id", name, teams = "total_rosters" }
  }
  public enum Problem: LocalizedError, Equatable {
    case nobody(String), none(String), unreachable, notAnID

    public var errorDescription: String? {
      switch self {
      case .nobody(let name): "No Sleeper user is named \(name). Check the spelling."
      case .none(let season): "This user has no Sleeper leagues in \(season). Try another username."
      case .unreachable: "Couldn’t reach Sleeper. Check your connection and try again."
      case .notAnID: "Enter the number after leagueId= in your league’s address."
      }
    }
  }
  private struct User: Decodable { var user_id: String }
  private struct State: Decodable { var season: String; var league_season: String?; var previous_season: String? }

  private let get: @Sendable (URL) async throws -> FetchReply
  private static let api = URL(string: "https://api.sleeper.app/v1")!

  public init(get: @escaping @Sendable (URL) async throws -> FetchReply) { self.get = get }

  public func leagues(of username: String) async throws -> [Found] {
    let name = Self.name(username)
    guard let user: User = try await read("user/\(name)") else { throw Problem.nobody(name) }
    guard let state: State = try await read("state/nfl") else { throw Problem.unreachable }
    let season = state.league_season ?? state.season
    // In spring Sleeper's leagues are a season ahead of its games, and `previous_season` is the one before those games.
    var asked: Set<String> = []
    for season in [season, state.season, state.previous_season].compactMap({ $0 }) where asked.insert(season).inserted {
      if let found: [Found] = try await read("user/\(user.user_id)/leagues/nfl/\(season)"), !found.isEmpty { return found }
    }
    throw Problem.none(season)
  }

  /// A username as typed, "@" and spaces and all.
  public static func name(_ typed: String) -> String {
    let name = typed.trimmingCharacters(in: .whitespacesAndNewlines)
    return name.hasPrefix("@") ? String(name.dropFirst()) : name
  }
  /// An ESPN league's number, from itself or from the league's address.
  public static func espn(_ typed: String) -> LeagueID? {
    let text = typed.trimmingCharacters(in: .whitespacesAndNewlines)
    let digits = text.range(of: "leagueId=", options: .caseInsensitive).map { text[$0.upperBound...].prefix { "0"..."9" ~= $0 } } ?? text[...]
    return digits.isEmpty || !digits.allSatisfy { "0"..."9" ~= $0 } ? nil : LeagueID(String(digits))
  }

  /// Sleeper answers null, or 404, for what isn't there.
  private func read<T: Decodable>(_ path: String) async throws -> T? {
    let reply: FetchReply
    do { reply = try await get(Self.api.appending(path: path)) } catch {
      try Task.checkCancellation()
      throw Problem.unreachable
    }
    if reply.status == 404 { return nil }
    guard reply.status == 200, let out = try? JSONDecoder().decode(T?.self, from: reply.body) as T?? else { throw Problem.unreachable }
    return out
  }
}
