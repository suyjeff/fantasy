import Foundation
import Testing

@testable import DesignCore

@Suite("Teams dropped on the trophy") struct FallTests {
  @Test("Every team has its place, whatever the size of the league", arguments: 2...20) func everybody(_ teams: Int) {
    #expect(Fall(teams: teams).count == teams)
  }

  @Test("A league larger than any that was dropped keeps the largest one's places") func largest() {
    #expect(Fall(teams: 32).count == 20)
  }

  @Test("They come from out of sight, and soon lie still", arguments: 4...20) func falls(_ teams: Int) {
    let fall = Fall(teams: teams)
    #expect(fall.length <= 1.3)
    for index in 0..<teams {
      let start = fall.place(index, at: 0), end = fall.place(index, at: fall.length)
      #expect(start.y - start.size / 2 * 1.2 >= Fall.height - 0.5)
      #expect(fall.place(index, at: 9) == end)
      // Readable, on the floor or over it, and well inside the card.
      #expect(abs(end.turn) < 45)
      #expect(end.y - end.size / 2 > -1.5)
      #expect(end.y + end.size / 2 < Fall.height - 11)
      #expect(abs(end.x) + end.size / 2 <= Fall.width / 2 - 25)
    }
  }

  @Test("Nobody lies over anybody, and yours is the largest", arguments: 4...20) func apart(_ teams: Int) {
    let fall = Fall(teams: teams), ends = (0..<teams).map { fall.place($0, at: fall.length) }
    #expect(ends.map(\.size).max() == ends[0].size)
    // Whoever is over the trophy lies on top of it.
    for one in ends where abs(one.x) < Fall.trophy / 3 { #expect(one.y - one.size / 2 > Fall.trophy - 3) }
    if teams > 5 { #expect(ends.contains { abs($0.x) < Fall.trophy / 2 }) }
    for (index, one) in ends.enumerated() {
      for other in ends.dropFirst(index + 1) {
        #expect(hypot(one.x - other.x, one.y - other.y) > (one.size + other.size) / 2 * 0.9)
      }
    }
  }

  @Test("No swaying at the end: each only comes closer to its place", arguments: 4...20) func still(_ teams: Int) {
    let fall = Fall(teams: teams)
    for index in 0..<teams {
      let end = fall.place(index, at: fall.length)
      var last = Double.infinity
      for frame in 0...60 {
        let now = fall.place(index, at: fall.length - 0.3 + Double(frame) / 200), off = hypot(now.x - end.x, now.y - end.y)
        if last < 7 { #expect(off < last + 0.15) }
        last = off
      }
    }
  }

  @Test("Nothing jumps on the way") func smooth() {
    let fall = Fall(teams: 12)
    for index in 0..<12 {
      var last = fall.place(index, at: 0)
      for frame in 1...120 {
        let now = fall.place(index, at: Double(frame) / 120)
        #expect(hypot(now.x - last.x, now.y - last.y) < 10)
        last = now
      }
    }
  }
}
