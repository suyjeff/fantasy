import Foundation
import Testing

@testable import DesignCore

@Suite("Teams dropped around the trophy") struct TumbleTests {
  private let middle = Tumble.Piece(x: 2, y: 4, size: 66, turn: 0)
  private let pieces = [
    (-64, 26, 52, 4), (-57, -28, 46, 4), (111, 27, 40, 4), (-4, -59, 44, -4), (63, -5, 38, -7), (-106, -39, 42, 4), (5, 63, 36, -4),
  ].map { Tumble.Piece(x: $0.0, y: $0.1, size: $0.2, turn: $0.3) }
  private let top = -105.0

  @Test("They start out of sight and end where they belong") func ends() {
    let tumble = Tumble(pieces, around: middle, from: top)
    for (index, home) in pieces.enumerated() {
      let start = tumble.piece(index + 1, at: 0)
      #expect(start.y + start.size * 0.7 <= top)
      #expect(tumble.piece(index + 1, at: Tumble.length) == home)
    }
    #expect(tumble.piece(0, at: Tumble.length) == middle)
  }

  @Test("They land, sway and come to rest, with no jump at the end") func settles() {
    let tumble = Tumble(pieces, around: middle, from: top)
    for (index, home) in pieces.enumerated() {
      let after = stride(from: 0.75, to: Tumble.length, by: 1.0 / 60).map { tumble.piece(index + 1, at: $0) }
      // Still visibly on the way when the last has landed, and hardly moving at the end.
      #expect(after.contains { hypot($0.x - home.x, $0.y - home.y) > 3 })
      #expect(after.contains { abs($0.turn - home.turn) > 4 })
      let last = after[after.count - 1]
      #expect(hypot(last.x - home.x, last.y - home.y) < 0.5)
      #expect(abs(last.turn - home.turn) < 1.5)
    }
  }

  @Test("None sinks far into the words under them") func depth() {
    let tumble = Tumble(pieces, around: middle, from: top), lowest = pieces.map { $0.y + $0.size / 2 }.max()!
    for index in 1...pieces.count {
      for frame in 0...102 {
        let piece = tumble.piece(index, at: Double(frame) / 60)
        #expect(piece.y + piece.size / 2 < lowest + 20)
      }
    }
  }
}
