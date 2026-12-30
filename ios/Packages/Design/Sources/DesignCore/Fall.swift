import Foundation

/// A league's team pictures dropped around the trophy and on top of it: they fall, knock into each other and lie where they stop.
/// Worked out ahead by `scripts/falls.py`, one for each size of league, so it goes the same way every time.
public struct Fall: Sendable {
  /// Where one is: its middle across from the trophy and up from the floor it stands on, its side, and the degrees it is turned.
  public struct Place: Hashable, Sendable {
    public var x, y, size, turn: Double
  }

  private struct Point: Sendable {
    let time, x, y, turn: Double
  }

  /// How wide the card is that it was worked out for, and how much of it shows over the floor. All of it scales together.
  public static let width = 370.0, height = 170.0
  /// The trophy's square, which stands on the floor in the middle.
  public static let trophy = 72.0
  /// How long it takes until all of them lie still, in seconds.
  public let length: Double
  private let pieces: [(size: Double, points: [Point])]

  /// For so many teams, yours first and the largest. With an odd number the last to fall is left out, which nothing lies on.
  public init(teams: Int) {
    let sizes = Self.recorded.keys.sorted(), size = sizes.first { $0 >= teams } ?? sizes[sizes.count - 1]
    pieces = Self.recorded[size, default: ""].split(separator: "\n").prefix(teams).map { line in
      let words = line.split(separator: " ")
      return (
        Double(words[0]) ?? 0,
        words.dropFirst().map {
          let figures = $0.split(separator: ",").map { Double($0) ?? 0 }
          return Point(time: figures[0] / 1000, x: figures[1], y: figures[2], turn: figures[3])
        }
      )
    }
    length = pieces.compactMap(\.points.last?.time).max() ?? 0
  }

  public var count: Int { pieces.count }

  /// Where one is, `time` seconds in. Before its turn it waits over the card, out of sight.
  public func place(_ index: Int, at time: Double) -> Place {
    let (size, points) = pieces[index]
    let next = points.firstIndex { $0.time > time } ?? points.count
    let (a, b) = (points[max(0, next - 1)], points[min(next, points.count - 1)])
    let share = b.time > a.time ? min(1, max(0, (time - a.time) / (b.time - a.time))) : 0
    return Place(x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share, size: size, turn: a.turn + (b.turn - a.turn) * share)
  }
}
