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
  @Test("An ESPN league keeps the number it is opened by, however it is called once read") func espn() throws {
    var read = try JSONDecoder().decode(SettingsSlice.self, from: Golden.cases("wk13", "settings")[0].out.data())
    read.leagueId = "espn:1"
    var leagues = SavedLeagues()
    leagues.open(second)
    leagues.read(read)
    leagues.open(second)
    #expect(leagues.all.map(\.arg) == [second] && leagues.open?.title == read.league)
    #expect(leagues.again(second.over(.playoffs)) == second.over(.playoffs))
    // Sleeper's league 1 is another.
    #expect(!leagues.has(first))
  }
  @Test("The next launch opens a renewed league by its new number") func renewed() throws {
    let read = try JSONDecoder().decode(SettingsSlice.self, from: Golden.cases("wk13", "settings")[0].out.data())
    var leagues = SavedLeagues()
    leagues.open(first)
    leagues.read(read)
    var next = first.over(.playoffs)
    next.leagueId = read.leagueId
    #expect(leagues.again(first.over(.playoffs)) == next)
    leagues.open(next)
    #expect(leagues.all.map(\.title) == [read.league])
    let past = LoadArg(username: "someone", leagueId: "9", season: "2025")
    #expect(leagues.again(past) == past)
  }
  @Test("A league is the same place however it is priced, and another in another season") func place() {
    #expect(first.over(.playoffs).weighing(2).place == first.place && first.place != second.place)
    #expect(LoadArg(username: "someone", leagueId: "1", season: "2025").place != first.place)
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
