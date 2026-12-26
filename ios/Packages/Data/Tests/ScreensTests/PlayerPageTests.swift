import Foundation
import Golden
import Slices
import Testing
@testable import Screens

private func player(_ league: String, _ id: String) throws -> PlayerSlice {
  let found = try #require(try Golden.cases(league, "player").first { $0.arg["id"] == .string(id) })
  return try JSONDecoder().decode(PlayerSlice.self, from: found.out.data())
}

@Suite struct Players {
  @Test("What stands beside his figure") func beneath() throws {
    #expect(PlayerWords.beneath(try player("wk13", "4034")) == [.init(label: "Betting lines", value: "18.5")])
    // Live: his projection is no longer the large figure.
    #expect(PlayerWords.beneath(try player("live13", "9221")).map(\.label).suffix(2) == ["Projected", "Betting lines"])
    // Sleeper's only when it says something else.
    #expect(PlayerWords.beneath(try player("playoffs15", "4034")) == [.init(label: "Sleeper", value: "20.4")])
    #expect(PlayerWords.beneath(try player("preseason", "4034")).map(\.value) == ["15.5", "17.1"])
  }
  @Test("Your read stands beside the model's figure and never in it") func read() throws {
    let his = try player("wk13", "4034")
    #expect(PlayerWords.model(his) == "19.6")
    #expect(PlayerWords.yours(his) == "14.7")
    #expect(his.yours?.stop == 1)
    let none = try player("wk13", "9221")
    #expect(PlayerWords.model(none) == "25.1")
    #expect(PlayerWords.yours(none) == nil)
    #expect(none.yours?.stop == 3)
  }
  @Test("On bye this week there is still the season to have a read on") func bye() throws {
    let bye = try player("wk13", "11604")
    #expect(PlayerWords.model(bye) == nil)
    #expect(PlayerWords.readable(bye))
    #expect(bye.yours?.lasts == .season)
    #expect(try player("wk13", "9221").yours?.lasts == .week)
    var set = bye
    set.yours?.pct = 0.25
    #expect(PlayerWords.yours(set) == nil)
    #expect(set.yours?.lasts == .week)
    var nobody = bye
    (nobody.perWeek.n, nobody.perWeek.text) = (nil, "–")
    #expect(!PlayerWords.readable(nobody))
    nobody.yours?.pct = 0.1
    #expect(PlayerWords.readable(nobody))
  }
  @Test("A stop nobody offers any more reads as the nearest") func stops() throws {
    var yours = try #require(try player("wk13", "4034").yours)
    yours.pct = 0.2
    #expect(yours.stop == 5)
  }
  @Test("A week in the chart, by its opponent") func week() throws {
    let weeks = try player("wk13", "4034").weeks
    #expect(PlayerWords.week(weeks[0]) == "Week 1 vs LAR")
  }
}
