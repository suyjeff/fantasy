import Foundation
import Golden
import Slices
import Testing

@testable import Screens

@Suite("The leagues in the app") struct SavedLeaguesTests {
  private let first = LoadArg(username: "someone", leagueId: "1")
  private let second = LoadArg(provider: .espn, leagueId: "1", teamId: "4")

  @Test("Opening one adds it once, without its season or how it is priced") func opening() {
    var leagues = SavedLeagues()
    leagues.open(first.over(.playoffs).weighing(2), name: "One")
    leagues.add(second, name: "Two")
    leagues.open(first)
    #expect(leagues.all.map(\.title) == ["One", "Two"] && leagues.all[0].arg == first)
    #expect(leagues.open?.title == "One" && leagues.has(second))
    #expect(leagues.all.map(\.from) == ["Sleeper, @someone", "ESPN"])
    // An earlier season is still that league.
    leagues.open(LoadArg(username: "someone", season: "2025"))
    #expect(leagues.all.count == 2 && leagues.open?.title == "One")
  }
  @Test("The open one stays, and another goes") func removing() {
    var leagues = SavedLeagues()
    leagues.open(first)
    leagues.add(second)
    leagues.remove(SavedLeague(first).id)
    #expect(leagues.all.count == 2)
    leagues.remove(SavedLeague(second).id)
    #expect(leagues.all.map(\.arg) == [first])
  }
  @Test("Once read it has its name, and its number of this season") func reading() throws {
    let slice = try JSONDecoder().decode(SettingsSlice.self, from: Golden.cases("wk13", "settings")[0].out.data())
    var leagues = SavedLeagues()
    leagues.open(first)
    #expect(leagues.open?.title == "Your League")
    leagues.read(slice)
    #expect(leagues.open?.title == slice.league && leagues.open?.arg.leagueId == slice.leagueId)
    // Never one that is there already.
    leagues.open(first)
    leagues.read(slice)
    #expect(leagues.all.map(\.id) == [SavedLeague(LoadArg(leagueId: slice.leagueId)).id, SavedLeague(first).id])
  }
  @Test("They are kept, and the one from before there could be several is among them") func kept() throws {
    let name = "leagues \(UUID())"
    let kept = Remembered(try #require(UserDefaults(suiteName: name)))
    defer { UserDefaults().removePersistentDomain(forName: name) }
    #expect(kept.leagues.all.isEmpty)
    kept.league = first
    var leagues = kept.leagues
    #expect(leagues.open?.arg == first)
    leagues.add(second, name: "Two")
    kept.leagues = leagues
    #expect(kept.leagues == leagues)
  }
}
