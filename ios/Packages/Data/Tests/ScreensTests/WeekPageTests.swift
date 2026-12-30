import Foundation
import Golden
import Slices
import Testing
@testable import Screens

private func week(_ league: String) throws -> WeekSlice {
  try JSONDecoder().decode(WeekSlice.self, from: Golden.cases(league, "week")[0].out.data())
}

@Suite struct Weeks {
  @Test("Every league has an order with no section twice", arguments: try! Golden.leagues())
  func order(_ league: String) throws {
    let order = WeekSection.order(try week(league))
    #expect(Set(order).count == order.count)
  }
  @Test("Each part of the week leads with its own") func phases() throws {
    #expect(Array(WeekSection.order(try week("wk5")).prefix(4)) == [.reveal, .last, .matchup, .moves])
    #expect(Array(WeekSection.order(try week("live13")).prefix(3)) == [.matchup, .playing, .plays])
    #expect(WeekSection.order(try week("preseason")) == [.next, .moves, .warnings])
    var slice = try week("wk13")
    slice.phase = .before
    #expect(Array(WeekSection.order(slice).prefix(2)) == [.matchup, .moves])
    slice.phase = .settled
    #expect(Array(WeekSection.order(slice).prefix(4)) == [.matchup, .plays, .moves, .next])
  }
  @Test("The weeks to go back to end with this one, which has no number to go by", arguments: try! Golden.leagues())
  func stops(_ league: String) throws {
    let slice = try week(league), stops = WeekWords.stops(slice)
    #expect(stops.dropLast().map(\.week) == slice.past.map(\.week) && stops.last?.week == nil)
    #expect(WeekWords.hasPast(slice) == (stops.count > 1))
    if league == "wk13" {
      #expect(stops.dropLast().last?.spoken == "Week 12, won" && stops.dropLast().last?.mark == "W")
      #expect(stops.last?.name == "Week 13" && stops.last?.mark == "Now")
    }
  }
  @Test("News is nothing to do") func moves() throws {
    let toDo = WeekWords.moves(try week("asgm11").moves).toDo
    #expect(toDo.map(\.kind) == [.add, .add])
    #expect(toDo.first.flatMap(WeekWords.route) == .waiver("4227"))
    // News with no headline is not sent, and no recording has one: the adds stand in for it.
    let news = toDo.map { move in var copy = move; copy.kind = .news; return copy }
    #expect(WeekWords.moves(news).toDo.isEmpty && WeekWords.moves(news).news == news)
    for league in try Golden.leagues() { for move in try week(league).moves { #expect(WeekWords.route(move) != nil, "\(league) \(move.key)") } }
  }
  @Test("Who is left, and where a live score is heading") func sides() throws {
    let live = try #require(try week("live13").matchup)
    #expect(WeekWords.left(live.a, over: false) == "3 playing, 3 to play")
    #expect(WeekWords.toPlay(live.a, over: false) == ["3 playing", "3 to play"])
    #expect(WeekWords.heading(live.a) == "104.7")
    #expect(WeekWords.left(live.a, over: true) == "Final")
    #expect(WeekWords.winner(live) == nil)
    let before = try #require(try week("wk5").matchup)
    #expect(WeekWords.left(before.a, over: false) == "9 to play")
    #expect(WeekWords.heading(before.a) == nil)
    let none = try #require(try week("results13").matchup)
    #expect(WeekWords.left(none.a, over: false) == nil)
    var over = live
    over.over = true
    #expect(WeekWords.winner(over) == ((live.a.score.value.n ?? 0) > (live.b.score.value.n ?? 0) ? live.a : live.b).team.id)
    #expect(WeekWords.decided("Nabers and Mahomes", over: false) == "Key players: Nabers and Mahomes")
    #expect(WeekWords.decided("Nabers", over: false) == "Key player: Nabers")
    #expect(WeekWords.decided("Nabers", over: true) == "Key player: Nabers")
  }
  @Test("The live score is up while the week is played, and at no other time") func live() throws {
    var slice = try week("live13")
    #expect(WeekWords.live(slice) == slice.matchup)
    for phase in WeekPhase.allCases where phase != .live {
      slice.phase = phase
      #expect(WeekWords.live(slice) == nil)
    }
  }
  @Test("Stakes in the season, and in the playoffs where a loss ends it") func stakes() throws {
    #expect(WeekWords.stakes(try week("live13").stakes) == .init(now: "87%", win: .init(odds: ">99%", change: .up), loss: .init(odds: "75%", change: .down)))
    #expect(WeekWords.stakes(try week("playoffs15").stakes) == .init(now: "8%", win: .init(odds: "15%", change: .up), loss: .init(odds: "0%", change: .down)))
    var close = try #require(try week("live13").stakes)
    close.win.n = close.now.n.map { $0 + 0.02 }
    #expect(WeekWords.stakes(close)?.win?.change == .little)
    #expect(WeekWords.stakes(nil) == nil)
  }
  @Test("NFL games: the score once there is one, and no swing once it's over") func games() throws {
    let games = try week("live13").games
    #expect(WeekWords.title(games[0]) == "KC 23, LAR 10")
    #expect(WeekWords.when(games[0]) == "Final")
    #expect(WeekWords.swing(games[0]) == nil)
    #expect(WeekWords.title(games[1]) == "SF at NYG")
    #expect(WeekWords.swing(games[1]) == "±23%")
    #expect(WeekWords.swing(games[3]) == nil)
  }
  @Test("A starter's game, his bye, and nothing with no schedule") func startersGame() throws {
    let slice = try JSONDecoder().decode(MatchupSlice.self, from: Golden.cases("live13", "matchup")[0].out.data())
    var side = try #require(slice.pairs.lazy.compactMap(\.a).first { $0.game != nil })
    side.game = "@ NYG"
    side.clock = "Q4 8:30"
    #expect(WeekWords.game(side) == "@ NYG, Q4 8:30")
    #expect(WeekWords.spokenGame(side) == ["at NYG", "Q4 8:30"])
    side.clock = nil
    side.score.kind = .final
    #expect(WeekWords.game(side) == "@ NYG, Final")
    side.game = "BYE"
    #expect(WeekWords.game(side) == "Bye")
    #expect(WeekWords.spokenGame(side) == ["bye"])
    side.game = nil
    #expect(WeekWords.game(side) == nil)
    #expect(WeekWords.spokenGame(side).isEmpty)
  }
  @Test("The reveal: out on Tuesday, and its day once games are on") func reveal() throws {
    #expect(WeekWords.reveal(try week("wk5").reveal, .reveal) == .init(title: "Week 4 Power Rank", detail: "Out now", seen: false, locked: false, week: 4))
    #expect(WeekWords.reveal(try week("live13").reveal, .live) == .init(title: "Week 13 Power Rank", detail: "Tue 6 AM ET", seen: false, locked: true))
    #expect(WeekWords.reveal(try week("preseason").reveal, .offseason) == nil)
  }
}
