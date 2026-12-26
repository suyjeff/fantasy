import Engine
import Foundation
import Slices
import Testing
@testable import Screens

@Suite struct Finding {
  @Test("Finding leagues by username, and why there are none") func finder() async throws {
    func finder(_ replies: [String: String]) -> Finder {
      Finder { url in
        guard let body = replies[String(url.path().dropFirst("/v1/".count))] else { return FetchReply(status: 404) }
        return FetchReply(status: 200, body: Data(body.utf8))
      }
    }
    let state = #"{"season":"2026","league_season":"2026","week":3}"#
    let user = #"{"user_id":"7","username":"someone"}"#
    let found = #"[{"league_id":"12","name":"Fixture League","total_rosters":12,"season":"2026"}]"#
    let good = finder(["user/someone": user, "state/nfl": state, "user/7/leagues/nfl/2026": found])
    #expect(try await good.leagues(of: " @someone ") == [.init(id: "12", name: "Fixture League", teams: 12)])
    for typed in ["1234567", " 1234567 ", "https://fantasy.espn.com/football/league?leagueId=1234567&seasonId=2026", "fantasy.espn.com/football/team?seasonId=2026&LEAGUEID=1234567"] {
      #expect(Finder.espn(typed) == "1234567", "\(typed)")
    }
    for typed in ["", "my league", "https://fantasy.espn.com/football/league?leagueId=", "12a"] { #expect(Finder.espn(typed) == nil, "\(typed)") }
    // Before anyone has renewed, last season's.
    let spring = #"{"season":"2026","league_season":"2027","previous_season":"2025","week":0}"#
    let early = finder(["user/someone": user, "state/nfl": spring, "user/7/leagues/nfl/2027": "[]", "user/7/leagues/nfl/2026": found])
    #expect(try await early.leagues(of: "someone").map(\.id) == ["12"])
    await #expect(throws: Finder.Problem.none("2027")) { try await finder(["user/someone": user, "state/nfl": spring]).leagues(of: "someone") }
    await #expect(throws: Finder.Problem.nobody("no one")) { try await finder(["user/no%20one": "null"]).leagues(of: "no one") }
    await #expect(throws: Finder.Problem.none("2026")) { try await finder(["user/someone": user, "state/nfl": state, "user/7/leagues/nfl/2026": "[]"]).leagues(of: "someone") }
    await #expect(throws: Finder.Problem.unreachable) { try await Finder { _ in throw URLError(.notConnectedToInternet) }.leagues(of: "someone") }
    await #expect(throws: Finder.Problem.unreachable) { try await finder(["user/someone": "<html>"]).leagues(of: "someone") }
  }
}
