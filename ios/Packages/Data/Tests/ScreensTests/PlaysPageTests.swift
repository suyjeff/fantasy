import Foundation
import Golden
import Slices
import Testing
@testable import Screens

private func plays(_ league: String) throws -> PlaysSlice {
  try JSONDecoder().decode(PlaysSlice.self, from: Golden.cases(league, "plays")[0].out.data())
}

@Suite struct Plays {
  @Test("Both lists hold every play once, whoever's are shown") func lists() throws {
    let slice = try plays("live13")
    #expect(!slice.plays.isEmpty)
    for shown in PlaysShown.allCases {
      let all = PlayWords.plays(slice, shown)
      #expect(PlayWords.scores(all).count + PlayWords.big(all).count == all.count)
    }
    #expect(PlayWords.plays(slice, .mine).count + PlayWords.plays(slice, .theirs).count == slice.plays.count)
    let mine = PlayWords.plays(slice, .mine)
    #expect(PlayWords.scores(mine).count == slice.mine?.scores)
    #expect(PlayWords.big(mine).count == slice.mine?.big)
    let brief = PlayWords.brief(slice)
    #expect(brief.first?.clock == slice.plays[0].clock && brief.dropFirst().allSatisfy { PlayWords.isScore($0.kind) })
    #expect(PlayWords.scores(brief).count == PlayWords.scores(slice.plays).count)
  }
  @Test("What a play and a side say") func words() throws {
    let slice = try plays("live13")
    let score = try #require(slice.plays.first { $0.side == .mine && $0.kind == .td })
    #expect(PlayWords.detail(score) == "14-yd TD catch, Q2 14:30")
    #expect(PlayWords.summary(try #require(slice.mine)) == "Dense Tables: 3 scores and 7 big plays, +34.1 points")
    var one = try #require(slice.mine)
    (one.scores, one.big) = (0, 1)
    #expect(PlayWords.summary(one) == "Dense Tables: 1 big play, +34.1 points")
    one.big = 0
    #expect(PlayWords.summary(one) == "Dense Tables: none yet")
  }
  @Test("Why there are none") func none() throws {
    var slice = try plays("live13")
    slice.waiting = 1
    #expect(PlayWords.none(slice, .mine) == "1 game’s plays aren’t in yet.")
    slice.waiting = 0
    #expect(PlayWords.none(slice, .mine) == "Your starters have none yet.")
  }
  @Test("You score at the right end and they at the left, and every dot is on the field") func places() throws {
    for play in try plays("live13").plays {
      for spot in [play.from, play.to] {
        let place = PlayWords.place(spot, play.side)
        #expect((0...1).contains(place.x) && (0...1).contains(place.y))
      }
      let end = PlayWords.place(play.to, play.side).x
      if play.kind == .td { #expect(play.side == .mine ? end > 110.0 / 120 : end < 10.0 / 120) }
    }
    // Each side sees it from behind its own goal line, so theirs is turned about.
    var spot = try #require(try plays("live13").plays.first).from
    (spot.x, spot.y) = (20, 0.1)
    let (yours, theirs) = (PlayWords.place(spot, .mine), PlayWords.place(spot, .theirs))
    #expect((yours.x, yours.y) == (0.25, 0.1))
    #expect((theirs.x, theirs.y) == (0.75, 0.9))
  }
}
