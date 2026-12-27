import Foundation
import Golden
import Slices
import Testing
@testable import Screens

@Suite struct SettingsPages {
  let slice: SettingsSlice
  let open = LoadArg(username: "manager5", leagueId: "100000000000009901", horizon: .nextSix)

  init() throws { slice = try JSONDecoder().decode(SettingsSlice.self, from: Golden.cases("wk13", "settings")[0].out.data()) }

  @Test("Another league keeps everything but the league") func leagues() {
    let choices = SettingsWords.leagues(open, slice)
    #expect(choices.map(\.name) == ["Fixture League 2", "Fixture League"])
    #expect(choices.map(\.isOpen) == [false, true])
    #expect(choices[0].opens == LoadArg(username: "manager5", leagueId: "100000000000009927", horizon: .nextSix))
    // One picked is marked before it has been read.
    #expect(SettingsWords.leagues(choices[0].opens, slice).map(\.isOpen) == [true, false])
    #expect(SettingsWords.leagues(open, nil).isEmpty)
  }
  @Test("This season goes by no name, and another's Sleeper league is left to the engine") func seasons() {
    let choices = SettingsWords.seasons(open, slice)
    #expect(choices.map(\.name) == ["2026", "2025", "2024"])
    #expect(choices.map(\.isOpen) == [true, false, false])
    #expect(choices[0].opens == open)
    #expect(choices[1].opens == LoadArg(username: "manager5", season: "2025", horizon: .nextSix))
    #expect(SettingsWords.seasons(choices[1].opens, slice)[0].opens == LoadArg(username: "manager5", horizon: .nextSix))
    let espn = LoadArg(provider: .espn, leagueId: "1234567", teamId: "4")
    #expect(SettingsWords.seasons(espn, slice)[1].opens == LoadArg(provider: .espn, leagueId: "1234567", teamId: "4", season: "2025"))
  }
  @Test("Words") func words() {
    #expect(SettingsWords.account(open) == ("Sleeper user", "@manager5"))
    #expect(SettingsWords.account(LoadArg(provider: .espn, leagueId: "1234567")) == ("ESPN league", "1234567"))
    #expect(SettingsWords.ahead(slice.weeksAhead) == "Trades and free agents are valued on weeks 13–17.")
    #expect(SettingsWords.ahead([14]) == "Trades and free agents are valued on week 14.")
    #expect([1, 1.5].map(SettingsWords.weight) == ["1×", "1.5×"])
  }
}
