import Foundation
import Golden
import Slices
import Testing
@testable import Screens

@Suite struct SearchPages {
  private func page(_ page: String, _ label: String) throws -> SearchSlice.Page {
    try JSONDecoder().decode(SearchSlice.Page.self, from: JSONEncoder().encode(["page": page, "label": label, "section": ""]))
  }

  @Test("Every page the engine finds has a place, but for Settings", arguments: try! Golden.leagues()) func routes(_ league: String) throws {
    for found in try Golden.cases(league, "search") {
      for page in try JSONDecoder().decode(SearchSlice.self, from: found.out.data()).pages {
        #expect((SearchWords.route(page.page) == nil) == page.page.hasPrefix("settings"), "\(page.page)")
      }
    }
    #expect(SearchWords.route("matchup/4/8") == .matchup("4", "8"))
    #expect(SearchWords.route("nowhere") == nil)
  }
  @Test("A tab found by three of its pages is there once, by the best") func places() throws {
    let found = try SearchWords.places([page("playoffs", "Playoffs"), page("playoffs/race", "The race"), page("trades", "Trades"), page("settings/data", "Data"), page("teams", "Teams")])
    #expect(found == [.init(name: "Playoffs", on: "League", route: .tab(.league)), .init(name: "Trades", on: nil, route: .tab(.trades))])
  }
  @Test("A row says his rank, his team and whose he is") func rows() throws {
    let slice = try JSONDecoder().decode(PlayersSlice.self, from: Golden.cases("wk13", "players")[0].out.data())
    let first = try #require(slice.rows.first)
    #expect(SearchWords.detail(first) == "RB1 · DET · Square Corners")
    #expect(SearchWords.figures(first, .ahead).under == first.value)
    #expect(SearchWords.figures(first, .toDate).main == first.ppg)
  }
}
