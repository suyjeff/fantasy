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
    #expect(WhatIfWords.count(arg) == "No results picked")
    arg = WhatIfWords.toggled(arg, "13:4:8", winner: "4")
    #expect(WhatIfWords.picked(arg, "13:4:8") == "4" && WhatIfWords.count(arg) == "1 result picked")
    arg = WhatIfWords.toggled(arg, "13:4:8", winner: "8")
    #expect(arg.picks == [Pick("13:4:8", winner: "8")])
    arg = WhatIfWords.toggled(arg, "13:4:8", winner: "8")
    #expect(WhatIfWords.count(arg) == "No results picked")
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
    // Every game is there once, among yours or in its week.
    let yours = WhatIfWords.mine(plain), weeks = WhatIfWords.others(plain)
    let all = yours + weeks.flatMap(\.games)
    #expect(all.count == plain.games.count && Set(all.map(\.key)) == Set(plain.games.map(\.key)))
    #expect(yours.map(\.key) == ["13:4:8", "14:3:4"] && weeks.map(\.week) == [13, 14])
    let arg = WhatIfArg(picks: [Pick("13:4:8", winner: "4"), Pick("13:6:10", winner: "6")])
    #expect(weeks.map { WhatIfWords.picked(arg, in: $0) } == ["1 result picked", nil])
    #expect(WhatIfWords.change(12) == "+12" && WhatIfWords.change(-3) == "−3")
  }
  @Test("Each way in says what it takes") func paths() throws {
    let slice = try read("wk13", "paths", PathsSlice.self)
    #expect(slice.rows.map(PathWords.title) == ["Win Out", "Win 1 of 2", "Lose Out"])
    #expect(PathWords.how(slice.rows[1]) == "Beat Mono Labels, lose to Dot Grid")
    #expect(PathWords.how(slice.rows[2]) == "Lose to Dot Grid and Mono Labels")
    #expect(PathWords.need(slice.rows[2]) == "If Flat Fills beats Terse Copy in week 13: 47%")
    #expect(PathWords.clinch(slice) == "Clinch with 2 wins")
    let early = try read("wk5", "paths", PathsSlice.self)
    #expect(!early.clinchExact && PathWords.clinch(early) == "Clinch with at most \(early.clinchWins ?? 0) wins")
    #expect(PathWords.opponent(slice.rounds[0]) == "Most likely opponent Terse Copy, 38%")
  }
  @Test("A bracket's sides are teams, or where they come from") func bracket() throws {
    let draw = try #require(try read("playoffs15", "bracket", BracketSlice.self).winners)
    #expect(BracketWords.heading(draw.rounds[0]) == "Quarterfinals, week 15")
    let next = draw.rounds[1].games[0]
    #expect(BracketWords.figure(next.a, in: next) == nil && BracketWords.figure(next.a, in: next, after: draw.rounds[0]) == "Bye")
    #expect(BracketWords.open(next.b) == "Winner" && BracketWords.feeders(next.b, draw.rounds[0]).map(\.name) == ["Square Corners", "Plex Sans"])
    // Nobody is in a semifinal's other half yet, so a finalist could be anyone.
    #expect(BracketWords.feeders(draw.rounds[2].games[0].a, draw.rounds[1]).isEmpty)
    #expect(BracketWords.reach(draw.rounds[2].games[0].a, draw.rounds[0...1]).map(\.name) == ["Dot Grid", "Square Corners", "Plex Sans"])
    #expect(draw.rounds.map { BracketWords.columns($0).map(\.count) } == [[1, 1], [1, 1], [1]] && BracketWords.placement(draw).isEmpty)
    #expect(BracketWords.mine(draw.rounds[0]) == 1 && BracketWords.mine(draw.rounds[1]) == nil)
    #expect(BracketWords.spoken(draw.rounds[0].games[0]) == "Square Corners 44% against Plex Sans 56%")
  }
  @Test("A round looks back once it is over") func recap() throws {
    var draw = try #require(try read("playoffs15", "bracket", BracketSlice.self).winners)
    var round = draw.rounds[0]
    #expect(!BracketWords.isOver(round))
    for i in round.games.indices {
      round.games[i].state = .final
      round.games[i].winner = round.games[i].b.team?.id
      round.games[i].a.points = try JSONDecoder().decode(Figure.self, from: Data(#"{"n":90.1,"text":"90.1"}"#.utf8))
      round.games[i].b.points = try JSONDecoder().decode(Figure.self, from: Data(#"{"n":102.5,"text":"102.5"}"#.utf8))
    }
    #expect(BracketWords.isOver(round))
    let game = round.games[0], team = try #require(game.b.team)
    #expect(BracketWords.spoken(game) == "\(team.name) 102.5 beat Square Corners 90.1")
    (draw.rounds, draw.champion) = ([round], round.byes[0])
    #expect(BracketWords.run(draw) == [.init(name: "Quarterfinal", result: "Bye")] && BracketWords.finalScore(draw) == nil)
    draw.champion = team
    #expect(BracketWords.run(draw) == [.init(name: "Quarterfinal", result: "+12.4", opponent: game.a.team)] && BracketWords.finalScore(draw)?.spoken == "102.5 to 90.1")
    let who = String(decoding: try JSONEncoder().encode(team), as: UTF8.self)
    func recap(_ now: Double, _ was: Double) throws -> RoundRecapSlice.TitleOdds {
      try JSONDecoder().decode(RoundRecapSlice.TitleOdds.self, from: Data("{\"team\":\(who),\"now\":{\"n\":\(now),\"text\":\"\"},\"was\":{\"n\":\(was),\"text\":\"\"}}".utf8))
    }
    #expect(try BracketWords.change(recap(0.41, 0.28)) == 13)
    // 26% and 59% are shown, and 33 is between them.
    #expect(try BracketWords.change(recap(0.594, 0.256)) == 33)
  }
  @Test("Seasons played are counted as they go by") func tally() throws {
    let slice = try #require(try JSONDecoder().decode(PlayedSeasonSlice?.self, from: Golden.cases("wk13", "playSeason")[0].out.data()))
    var tally = SeasonWords.Tally()
    tally.add(slice)
    #expect(tally.spoken == nil && !slice.stories.isEmpty && slice.standings.map(\.seed) == Array(1...slice.standings.count))
    let final = try #require(SeasonWords.final(slice))
    #expect(final.winner.name == "Terse Copy" && final.loser.name == "Plex Sans" && final.scores == ("105.5", "49.0"))
    let moments = SeasonWords.moments(slice)
    #expect(moments.map { "\($0.when): \($0.kind)" } == ["Week 13: Close game", "Week 13: Blowout", "Final standings: Last spot", "Quarterfinals: Upset", "Semifinals: Upset"])
    #expect(moments.map { $0.game == nil } == [false, false, true, false, false])
    #expect(moments[3].spoken == "Quarterfinals, Upset, Hairline Rules beat Square Corners, 94.1 to 79.5")
    tally.add(slice)
    #expect(tally.spoken == "2 simulations: 2 playoff spots, no titles")
  }
  @Test("A champion's line says who they beat") func champions() throws {
    let slice = try JSONDecoder().decode(ChampionsSlice.self, from: Data(#"""
      {"titles":[{"season":"2025","champion":{"name":"A","avatar":null,"seed":3,"points":{"n":131.2,"text":"131.2"},"team":null},"runnerUp":{"name":"B","avatar":null,"seed":1,"points":{"n":118.6,"text":"118.6"},"team":null},"won":2},
      {"season":"2024","champion":{"name":"A","avatar":null,"seed":null,"points":{"n":null,"text":"–"},"team":null},"runnerUp":null,"won":1}],"seeds":[{"seed":1,"won":1,"lost":2}],"missed":null}
      """#.utf8))
    #expect(ChampionWords.detail(slice.titles[0]) == "3rd seed, 2 titles" && ChampionWords.score(slice.titles[0])?.spoken == "131.2 to 118.6")
    #expect(ChampionWords.detail(slice.titles[1]) == nil && ChampionWords.score(slice.titles[1]) == nil)
    #expect(ChampionWords.lost(slice.seeds[0]) == "2 lost finals" && ChampionWords.beat(slice.titles[0]) == "Beat B in the final")
  }
  @Test("There is something to play with only while games are left") func plays() throws {
    #expect(LeagueWords.plays(try read("wk13", "race", RaceSlice.self)))
    for league in ["playoffs15", "results13"] { #expect(!LeagueWords.plays(try read(league, "race", RaceSlice.self)), "\(league)") }
  }
}
