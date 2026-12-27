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
  @Test("Who he is, whose, and what his figure is of") func head() throws {
    let his = try player("wk13", "4034"), live = try player("live13", "9221"), off = try player("wk13", "11604")
    #expect(PlayerWords.about(his.player) { _ in "San Francisco" } == "RB, San Francisco")
    #expect(PlayerWords.whose(his.owner, standing: his.standing) == "On your team" && PlayerWords.whose(live.owner, standing: live.standing) == "On Square Corners")
    #expect(PlayerWords.now(his) == "@ NYG, Sun")
    #expect(PlayerWords.now(live) == live.clock && PlayerWords.stats(live).hasSuffix(" @ ATL"))
    #expect(PlayerWords.isOff(off) && !PlayerWords.isOff(his))
    #expect(PlayerWords.whose(nil, standing: "Terse Copy") == "On Terse Copy" && PlayerWords.whose(nil, standing: "On waivers, clears Fri") == "On waivers until Friday")
    #expect(PlayerWords.standing("Free agent") == "Free agent")
    #expect(PlayerWords.beat(his)?.hasPrefix("Beat his projection in ") == true)
  }
  @Test("Other projections of his week, where they say something else") func others() throws {
    #expect(PlayerWords.pregame(try player("wk13", "4034")) == nil)
    #expect(PlayerWords.pregame(try player("live13", "9221")) == "25.1")
    #expect(PlayerWords.sleeper(try player("wk13", "4034")) == nil)
    #expect(PlayerWords.sleeper(try player("playoffs15", "4034")) == "20.4")
  }
  @Test("The weeks ahead start after the one his figure is for") func ahead() throws {
    let weeks = PlayerWords.ahead(try player("wk13", "4034"))
    #expect(weeks.map(\.week) == [14, 15, 16, 17] && weeks.map(\.opponent) == ["LAR", "LAC", "KC", "PHI"] && weeks.map(\.playoff) == [false, true, true, true])
    let all = PlayerWords.ahead(try player("preseason", "4034"))
    #expect(all.first?.week == 1 && all.first { $0.week == 8 }?.opponent == nil)
    #expect(PlayerWords.ahead(try player("results13", "4034")).isEmpty)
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
