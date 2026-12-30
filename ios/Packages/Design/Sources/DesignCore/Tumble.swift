import Foundation

/// Things dropped around another: they fall from above, land loose and a little askew, knock into each other, and are drawn in
/// around the middle until they lie where they belong. Worked out ahead, so that it goes the same way every time.
public struct Tumble: Sendable {
  /// Something nearly square, by its middle, with its side and how far it is turned.
  public struct Piece: Hashable, Sendable {
    public var x, y, size, turn: Double

    public init(x: Double, y: Double, size: Double, turn: Double) { (self.x, self.y, self.size, self.turn) = (x, y, size, turn) }
  }

  /// How long it takes until nothing moves that could be seen, in seconds.
  public static let length = 1.7
  private static let rate = 240.0

  /// The middle one first, at each step.
  private let steps: [[Piece]]

  /// `top` is the height nothing shows above. They come in from over it.
  public init(_ pieces: [Piece], around middle: Piece, from top: Double) {
    let home = [middle] + pieces
    var bodies = home.enumerated().map { Body($1, around: middle, from: top, isMiddle: $0 == 0) }
    // The lowest first, so that none has to pass another, and each a little sooner after the last.
    let order = home.indices.dropFirst().sorted { home[$0].y + home[$0].size / 2 > home[$1].y + home[$1].size / 2 }
    for (place, index) in order.enumerated() { bodies[index].start = 0.12 + 0.42 * pow(Double(place) / Double(max(1, pieces.count)), 0.85) }

    let count = Int(Self.length * Self.rate), step = 1 / Self.rate
    var steps: [[Piece]] = []
    steps.reserveCapacity(count + 1)
    for tick in 0..<count {
      let time = Double(tick) * step
      steps.append(bodies.map(\.piece))
      for index in bodies.indices { bodies[index].move(at: time, by: step, around: middle) }
      for second in bodies.indices.dropFirst() where time >= bodies[second].start {
        for first in 0..<second where time >= bodies[first].start { Body.collide(&bodies, first, second) }
      }
    }
    self.steps = steps + [home]
  }

  /// Where one is, `time` seconds in. The middle is 0, and the others follow in the order they were given.
  public func piece(_ index: Int, at time: Double) -> Piece {
    let along = min(max(0, time), Self.length) * Self.rate, before = min(Int(along), steps.count - 1), share = along - Double(before)
    let (a, b) = (steps[before][index], steps[min(before + 1, steps.count - 1)][index])
    return Piece(x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share, size: a.size, turn: a.turn + (b.turn - a.turn) * share)
  }
}

private struct Body {
  var piece: Tumble.Piece
  var start = 0.0
  private let home: Tumble.Piece
  private let isMiddle: Bool
  private var (vx, vy, spin) = (0.0, 250.0, 0.0)
  /// When it reached its height. Until then it falls.
  private var landed: Double?

  init(_ home: Tumble.Piece, around middle: Tumble.Piece, from top: Double, isMiddle: Bool) {
    (self.home, self.isMiddle, piece) = (home, isMiddle, home)
    guard !isMiddle else {
      (vy, landed) = (0, 0)
      return
    }
    // One that lies under the middle comes down beside it.
    let across = home.x - middle.x
    if home.y > middle.y + 4, abs(across) < middle.size / 2 + home.size / 2 + 2 {
      piece.x = middle.x + (across < 0 ? -1 : 1) * (middle.size / 2 + home.size * 0.62 + 3)
    }
    piece.y = top - home.size * 0.72
    piece.turn += home.turn > 0 ? -30 : 30
  }

  mutating func move(at time: Double, by step: Double, around middle: Tumble.Piece) {
    guard time >= start else { return }
    if landed == nil, piece.y >= home.y {
      landed = time
      // Most of the fall is spent on landing.
      vy *= 0.42
    }
    if let landed {
      // It lies a little out from its place at first, and least downward, where the words are.
      let loose = isMiddle ? 0 : 0.2 * exp((landed - time) / 0.22), away = home.y - middle.y
      let (x, y) = (home.x + (home.x - middle.x) * loose, home.y + away * loose * (away > 0 ? 0.3 : 1))
      let (pull, turning) = isMiddle ? (30.0, 30.0) : (19.0, 15.0), (give, sway) = isMiddle ? (0.4, 0.4) : (0.34, 0.22)
      vx += (pull * pull * (x - piece.x) - 2 * give * pull * vx) * step
      vy += (pull * pull * (y - piece.y) - 2 * give * pull * vy) * step
      spin += (turning * turning * (home.turn - piece.turn) - 2 * sway * turning * spin) * step
    } else {
      vy += 3000 * step
    }
    piece.x += vx * step
    piece.y += vy * step
    piece.turn += spin * step
  }

  /// Two that touch are pushed apart, the smaller the farther, and set turning. They touch as circles do, but never where they
  /// lie in the end.
  static func collide(_ bodies: inout [Body], _ first: Int, _ second: Int) {
    let (a, b) = (bodies[first], bodies[second])
    let rest = hypot(b.home.x - a.home.x, b.home.y - a.home.y) - 0.5, room = min(rest, (a.home.size + b.home.size) * 0.54)
    let (dx, dy) = (b.piece.x - a.piece.x, b.piece.y - a.piece.y), distance = max(hypot(dx, dy), 0.001)
    guard distance < room else { return }
    let (nx, ny) = (dx / distance, dy / distance)
    let (weightA, weightB) = (a.home.size * a.home.size, b.home.size * b.home.size)
    let (shareA, shareB) = (weightB / (weightA + weightB), weightA / (weightA + weightB))
    let push = (room - distance) * 0.58
    bodies[first].piece.x -= nx * push * shareA
    bodies[first].piece.y -= ny * push * shareA
    bodies[second].piece.x += nx * push * shareB
    bodies[second].piece.y += ny * push * shareB
    let closing = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
    guard closing < 0 else { return }
    let bounce = -1.25 * closing, turn = 0.09 * bounce * ((b.vy - a.vy) * nx > (b.vx - a.vx) * ny ? 1 : -1)
    bodies[first].vx -= nx * bounce * shareA
    bodies[first].vy -= ny * bounce * shareA
    bodies[first].spin += turn * shareA
    bodies[second].vx += nx * bounce * shareB
    bodies[second].vy += ny * bounce * shareB
    bodies[second].spin += turn * shareB
  }
}
