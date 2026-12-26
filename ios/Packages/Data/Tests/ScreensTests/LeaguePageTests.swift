import Foundation
import Golden
import Slices
import Testing
@testable import Screens

@Suite struct LeaguePages {
  private func read<Slice: Decodable>(_ league: String, _ screen: String, _: Slice.Type = Slice.self) throws -> Slice {
    try JSONDecoder().decode(Slice.self, from: Golden.cases(league, screen)[0].out.data())
  }

  @Test("Every ranking has every team once, in order", arguments: try! Golden.leagues()) func rankings(_ league: String) throws {
    let slice = try read(league, "power", PowerSlice.self)
    for ranking in LeagueWords.rankings(slice) {
      let ranked = LeagueWords.ranked(slice, by: ranking)
      #expect(ranked.map(\.place) == Array(1...slice.rows.count))
      #expect(Set(ranked.map(\.line.team.id)).count == slice.rows.count)
      let figures = ranked.compactMap(\.figure.n)
      #expect(ranking == .power || figures == figures.sorted(by: >), "\(ranking)")
    }
  }
  @Test("A column with nothing in it isn't offered") func columns() throws {
    var slice = try read("wk13", "standings", StandingsSlice.self)
    #expect(LeagueWords.columns(slice) == LeagueWords.Column.allCases)
    for i in slice.rows.indices { (slice.rows[i].power, slice.rows[i].playoffs.text) = (nil, "–") }
    #expect(LeagueWords.columns(slice) == [.pf, .pa, .allPlay, .luck])
  }
  @Test("The odds are the season's until the bracket is set, and then the title's") func odds() throws {
    let season = try read("wk13", "race", RaceSlice.self), bracket = try read("playoffs15", "race", RaceSlice.self)
    #expect(LeagueWords.odds(season) == LeagueWords.Odds.allCases)
    #expect(LeagueWords.race(season) == "2 weeks left, 6 spots")
    #expect(LeagueWords.odds(bracket) == [.title])
    #expect(LeagueWords.race(bracket) == nil)
    #expect(LeagueWords.odds(try read("results13", "race", RaceSlice.self)).isEmpty)
  }
}
