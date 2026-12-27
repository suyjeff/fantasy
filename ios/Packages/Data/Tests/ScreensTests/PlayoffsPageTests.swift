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
  @Test("A round looks back once it is over") func recap() throws {
    var round = try #require(try read("playoffs15", "bracket", BracketSlice.self).winners).rounds[0]
    #expect(!BracketWords.isOver(round) && BracketWords.result(round.games[0]) == nil)
    for i in round.games.indices {
      round.games[i].state = .final
      round.games[i].winner = round.games[i].b.team?.id
      round.games[i].a.points = try JSONDecoder().decode(Figure.self, from: Data(#"{"n":90.1,"text":"90.1"}"#.utf8))
      round.games[i].b.points = try JSONDecoder().decode(Figure.self, from: Data(#"{"n":102.5,"text":"102.5"}"#.utf8))
    }
    #expect(BracketWords.isOver(round))
    let game = round.games[0], team = try #require(game.b.team)
    #expect(BracketWords.result(game) == "\(team.name) by 12.4")
    let recap = try JSONDecoder().decode(RoundRecapSlice.TitleOdds.self, from: Data("""
      {"team":\(String(decoding: JSONEncoder().encode(team), as: UTF8.self)),"now":{"n":0.41,"text":"41%"},"was":{"n":0.28,"text":"28%"}}
      """.utf8))
    #expect(BracketWords.change(recap) == 13)
  }
  @Test("Seasons played are counted as they go by") func tally() throws {
    let slice = try #require(try JSONDecoder().decode(PlayedSeasonSlice?.self, from: Golden.cases("wk13", "playSeason")[0].out.data()))
    var tally = SeasonWords.Tally()
    tally.add(slice)
    #expect(tally.words == nil && !slice.stories.isEmpty && slice.standings.map(\.seed) == Array(1...slice.standings.count))
    tally.add(slice)
    let (made, titles) = (slice.mine?.in == true ? 2 : 0, slice.champion?.mine == true ? 2 : 0)
    #expect(tally.words == "You made the playoffs in \(made) of 2, and won \(titles)")
  }
  @Test("A champion's line says who they beat") func champions() throws {
    let slice = try JSONDecoder().decode(ChampionsSlice.self, from: Data(#"""
      {"titles":[{"season":"2025","champion":{"name":"A","avatar":null,"seed":3,"points":{"n":131.2,"text":"131.2"},"team":null},"runnerUp":{"name":"B","avatar":null,"seed":1,"points":{"n":118.6,"text":"118.6"},"team":null},"won":2},
      {"season":"2024","champion":{"name":"A","avatar":null,"seed":null,"points":{"n":null,"text":"–"},"team":null},"runnerUp":null,"won":1}],"seeds":[{"seed":1,"won":1,"lost":2}]}
      """#.utf8))
    #expect(ChampionWords.detail(slice.titles[0]) == "#3 seed · over B (#1) · 2 titles" && ChampionWords.score(slice.titles[0]) == "131.2–118.6")
    #expect(ChampionWords.detail(slice.titles[1]) == "" && ChampionWords.score(slice.titles[1]) == nil)
    #expect(ChampionWords.record(slice.seeds[0]) == "1 title, 2 lost finals")
  }
  @Test("There is something to play with only while games are left") func plays() throws {
    #expect(LeagueWords.plays(try read("wk13", "race", RaceSlice.self)))
    for league in ["playoffs15", "results13"] { #expect(!LeagueWords.plays(try read(league, "race", RaceSlice.self)), "\(league)") }
  }
}
