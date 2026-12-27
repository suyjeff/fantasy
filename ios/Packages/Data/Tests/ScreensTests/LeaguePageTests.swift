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
  @Test("One menu has the odds still open and the season's figures") func shown() throws {
    let slice = try read("wk13", "standings", StandingsSlice.self), race = try read("wk13", "race", RaceSlice.self)
    let shown = LeagueWords.shown(slice, race)
    #expect(shown.map(\.title) == ["Playoff Odds", "Bye Odds", "Final Odds", "Title Odds", "Points Scored", "Points Allowed", "All-Play Record", "Luck", "Power Rank"])
    #expect(slice.rows.allSatisfy { shown[0].figure($0, race) == $0.playoffs.text })
    #expect(LeagueWords.shown(try read("results13", "standings"), try read("results13", "race")).first == .column(.pf))
    #expect(LeagueWords.shown(try read("playoffs15", "standings"), try read("playoffs15", "race")).first == .odds(.title))
  }
  @Test("A run and a status are written out") func words() throws {
    #expect(LeagueWords.streak("W7") == "won 7" && LeagueWords.streak("L1") == "lost 1" && LeagueWords.streak("") == nil)
    #expect(LeagueWords.detail("8-6", "Bye") == "8-6, bye" && LeagueWords.detail("7-7", "Missed") == "7-7, missed playoffs")
    let parts = try read("wk13", "power", PowerSlice.self).rows[0].parts
    #expect(parts.map(LeagueWords.standing) == ["Far above average", "Far above average", "Average", "Above average", "Above average"])
    #expect(LeagueWords.share(parts[0]) == "35% of score")
  }
  @Test("The odds are the season's until the bracket is set, and then the title's") func odds() throws {
    let season = try read("wk13", "race", RaceSlice.self), bracket = try read("playoffs15", "race", RaceSlice.self)
    #expect(LeagueWords.odds(season) == LeagueWords.Odds.allCases)
    #expect(LeagueWords.scenarios(season) == "Pick who wins the last 2 weeks")
    #expect(LeagueWords.odds(bracket) == [.title])
    #expect(LeagueWords.odds(try read("results13", "race", RaceSlice.self)).isEmpty)
  }
}
