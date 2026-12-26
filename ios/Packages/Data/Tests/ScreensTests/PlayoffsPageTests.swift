import Foundation
import Golden
import Slices
import Testing
@testable import Screens

@Suite struct PlayoffsPages {
  private func read<Slice: Decodable>(_ league: String, _ screen: String, at index: Int = 0, _: Slice.Type = Slice.self) throws -> Slice {
    try JSONDecoder().decode(Slice.self, from: Golden.cases(league, screen)[index].out.data())
  }

  @Test("A side picked twice is left to chance again, and the other side takes it over") func toggles() {
    var arg = WhatIfArg()
    #expect(WhatIfWords.untouched(arg) && WhatIfWords.count(arg) == "No results picked")
    arg = WhatIfWords.toggled(arg, "13:4:8", winner: "4")
    #expect(WhatIfWords.picked(arg, "13:4:8") == "4" && WhatIfWords.count(arg) == "1 result picked")
    arg = WhatIfWords.toggled(arg, "13:4:8", winner: "8")
    #expect(arg.picks == [Pick("13:4:8", winner: "8")])
    arg = WhatIfWords.toggled(arg, "13:4:8", winner: "8")
    #expect(WhatIfWords.untouched(arg))
    #expect(WhatIfWords.count(WhatIfArg(luck: .chaos)) == "No results picked, chaos luck")
  }
  @Test("Winning out is every game of yours, over what was picked") func out() throws {
    let slice = try read("wk13", "whatIf", WhatIfSlice.self)
    let start = WhatIfArg(picks: [Pick("13:4:8", winner: "8"), Pick("14:10:11", winner: "11")])
    let won = WhatIfWords.out(start, slice.games, winning: true), lost = WhatIfWords.out(start, slice.games, winning: false)
    #expect(Set((won.picks ?? []).map { "\($0.key) \($0.winner)" }) == ["14:10:11 11", "13:4:8 4", "14:3:4 4"])
    #expect(Set((lost.picks ?? []).map { "\($0.key) \($0.winner)" }) == ["14:10:11 11", "13:4:8 8", "14:3:4 3"])
  }
  @Test("The picks' effect is the race after less the race before") func change() throws {
    let plain = try read("wk13", "whatIf", WhatIfSlice.self), picked = try read("wk13", "whatIf", at: 1, WhatIfSlice.self)
    #expect(WhatIfWords.rows(plain, .playoffs).allSatisfy { $0.change == nil })
    let mine = try #require(WhatIfWords.rows(picked, .playoffs).first { $0.line.team.mine })
    #expect((mine.change ?? 0) > 0)
    #expect(WhatIfWords.weeks(plain).flatMap(\.games).count == plain.games.count)
    #expect(WhatIfWords.top(plain).count == plain.top.count)
    #expect(WhatIfWords.change(12) == "+12" && WhatIfWords.change(-3) == "−3")
  }
  @Test("Each way in says what it takes") func paths() throws {
    let slice = try read("wk13", "paths", PathsSlice.self)
    #expect(slice.rows.map(PathWords.title) == ["Win Out", "Win 1 of 2", "Lose Out"])
    #expect(PathWords.how(slice.rows[1]) == "Beat Mono Labels, lose to Dot Grid")
    #expect(PathWords.how(slice.rows[2]) == "Lose to Dot Grid and Mono Labels")
    #expect(PathWords.need(slice.rows[2]) == "If Flat Fills beats Terse Copy in week 13: 47%")
    #expect(PathWords.clinch(slice) == "2 wins get you in, whatever else happens")
    #expect(PathWords.opponent(slice.rounds[0]) == "Likeliest opponent Terse Copy, 38%")
  }
  @Test("A bracket's sides are teams, or where they come from") func bracket() throws {
    let draw = try #require(try read("playoffs15", "bracket", BracketSlice.self).winners)
    #expect(BracketWords.weeks(draw.rounds[0]) == "Week 15")
    let next = draw.rounds[1].games[0]
    #expect(BracketWords.side(next.a) == "Dot Grid" && BracketWords.side(next.b) == "#4–#5 winner")
    #expect(BracketWords.figure(next.a, in: next) == nil)
  }
  @Test("There is something to play with only while games are left") func plays() throws {
    #expect(LeagueWords.plays(try read("wk13", "race", RaceSlice.self)))
    for league in ["playoffs15", "results13"] { #expect(!LeagueWords.plays(try read(league, "race", RaceSlice.self)), "\(league)") }
  }
}
