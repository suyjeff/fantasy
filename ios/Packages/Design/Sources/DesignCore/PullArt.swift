import Foundation

/// The drawings a page pulled down shows, all in one weight of line in a box of 96 by 72. Each is drawn as far as the page is
/// pulled, and while the league is read its line clears from its start and is drawn again.
public enum PullArt: String, CaseIterable, Sendable {
  case field, ball, post

  public struct Stroke: Sendable {
    /// The laces of a ball turn with it, `x` from its middle.
    public enum Part: Equatable, Sendable { case line, ball, seam, tie(x: Double) }
    public let path: String
    /// The part of the whole over which it is drawn, from its start.
    public let drawn: ClosedRange<Double>
    public let part: Part
    init(_ path: String, _ drawn: ClosedRange<Double>, _ part: Part = .line) { (self.path, self.drawn, self.part) = (path, drawn, part) }
  }

  public static let (width, height, weight) = (96.0, 72.0, 6.0)
  /// How the ball lies: the middle of it, and its turn in degrees.
  public static let lie = (x: 65.0, y: 27.0, turn: -60.0)
  /// The ball that is kicked, about its middle, and the laces cut out of it.
  public static let kicked = (ball: "M-14 0C-10 -6.2 -5.6 -8.8 0 -8.8C5.6 -8.8 10 -6.2 14 0C10 6.2 5.6 8.8 0 8.8C-5.6 8.8 -10 6.2 -14 0Z", laces: "M-5.5 0H5.5M-2.8 -2.6V2.6M2.8 -2.6V2.6")

  public var strokes: [Stroke] {
    switch self {
    case .field:
      // Out from the middle of the left end zone, both ways, to the middle of the right one. What stands across is drawn as the
      // front passes it.
      [
        Stroke("M6 36V19C6 15.1 9.1 12 13 12H83C86.9 12 90 15.1 90 19V36", 0...1), Stroke("M6 36V53C6 56.9 9.1 60 13 60H83C86.9 60 90 56.9 90 53V36", 0...1),
        Stroke("M22 14V58", 0.14...0.42), Stroke("M48 14V58", 0.42...0.7), Stroke("M74 14V58", 0.7...0.98),
        Stroke("M35 12V20.5", 0.3...0.44), Stroke("M35 60V51.5", 0.3...0.44), Stroke("M61 12V20.5", 0.58...0.72), Stroke("M61 60V51.5", 0.58...0.72),
      ]
    case .ball:
      [
        Stroke("M4 58C12 67 35.5 68 35.5 52.5C35.5 41 17 41 17 52.5C17 64 35 67.5 44 61", 0...0.62),
        Stroke("M-29 0C-21 -12.2 -11.6 -17 0 -17C11.6 -17 21 -12.2 29 0", 0.34...0.94, .ball), Stroke("M-29 0C-21 12.2 -11.6 17 0 17C11.6 17 21 12.2 29 0", 0.34...0.94, .ball),
        Stroke("", 0...1, .seam), Stroke("", 0...1, .tie(x: -5)), Stroke("", 0...1, .tie(x: 5)),
      ]
    case .post:
      // Up from the ground, then out along the bar and up both sides at once.
      [Stroke("M48 66V46", 0...0.3), Stroke("M48 46H35C30.6 46 27 42.4 27 38V14", 0.22...1), Stroke("M48 46H61C65.4 46 69 42.4 69 38V14", 0.22...1)]
    }
  }

  /// Where a drawing stands: how far it is pulled, how long the league has been read, and how far into its end it is.
  public struct Moment: Equatable, Sendable {
    public var pulled: Double
    public var reading: Double?
    public var ending: Double
    public init(pulled: Double, reading: Double? = nil, ending: Double = 0) { (self.pulled, self.reading, self.ending) = (pulled, reading, ending) }
  }

  /// Seconds for the line to clear, and again to be drawn: on a ball, as long as its laces take to go over once.
  private var run: Double { self == .ball ? 0.85 : 0.62 }
  /// The kick comes first, and the line runs once it is over the bar.
  private var wait: Double { self == .post ? 0.5 : 0 }
  /// The least a pull is seen to read for: enough for the kick to be over.
  public var least: Double { self == .post ? 1 : 0.7 }
  private static func soft(_ x: Double) -> Double { x * x * (3 - 2 * x) }
  private static func within(_ x: Double) -> Double { min(1, max(0, x)) }

  /// The part of a stroke that is there, from 0 to 1 of its length; nil for none of it.
  public func shown(_ stroke: Stroke, at now: Moment) -> ClosedRange<Double>? {
    func part(_ whole: Double) -> Double { Self.within((whole - stroke.drawn.lowerBound) / (stroke.drawn.upperBound - stroke.drawn.lowerBound)) }
    func range(_ from: Double, _ to: Double) -> ClosedRange<Double>? { to - from > 0.001 ? from...to : nil }
    let turn = max(0, (now.reading ?? 0) - wait) / run
    if stroke.part == .ball || turn == 0 { return range(0, part(now.pulled)) }
    let at = turn.truncatingRemainder(dividingBy: 2)
    if at < 1 { return range(part(Self.soft(at)) * (1 - now.ending), 1) }
    let drawn = part(Self.soft(at - 1))
    return range(0, drawn + (1 - drawn) * now.ending)
  }

  /// Half the ball's height at `x` from its middle, which its laces lie on.
  fileprivate static func girth(_ x: Double) -> Double { 17 * (1 - pow(abs(x / 29), 2.1)) }

  /// The laces of a ball that turns about its length. Your pull brings them up from its lower side to the front, and while it is
  /// read they go over the top, into its outline, as the next come up from below: nothing fades, so nothing blinks. `y` is where
  /// they are at a distance `x` from the middle, `along` of the way round from there.
  public struct Laces: Sendable {
    let angle: Double
    public var width: Double { 2.5 + 2.5 * cos(angle) }
    public func y(_ x: Double, along: Double = 0) -> Double { -PullArt.girth(x) * sin(min(.pi / 2, max(-.pi / 2, angle + along))) }
  }
  /// How far along its side a tie reaches each way.
  public static let tie = 0.3

  public func laces(at now: Moment) -> Laces? {
    guard self == .ball, now.reading != nil || now.pulled > 0.62 else { return nil }
    let turn: Double
    if let reading = now.reading {
      // It gathers speed.
      let start = 0.35
      turn = .pi / run * (reading < start ? reading * reading / 2 / start : reading - start / 2)
    } else {
      turn = -.pi / 2 * (1 - Self.soft(Self.within((now.pulled - 0.62) / 0.38)))
    }
    return Laces(angle: turn - .pi * (turn / .pi).rounded())
  }

  /// The kick, once, as you let go: up off the ground, slowing until it hangs between the posts, and away into the distance.
  /// Where the ball is, its turn in degrees, its size and how plain. Nil before and after.
  public func kick(at now: Moment) -> (y: Double, turn: Double, scale: Double, opacity: Double)? {
    guard self == .post, let reading = now.reading else { return nil }
    let along = (reading - 0.06) / 0.95
    guard along > 0, along < 1 else { return nil }
    let up = 1 - pow(1 - Self.within(along / 0.72), 2.4), away = Self.within((along - 0.45) / 0.55)
    return (72 - 48 * up + 7 * away * away, -40 + 300 * (1 - pow(1 - along, 1.5)), 1.15 - 0.45 * up - 0.34 * Self.soft(away), Self.within(along / 0.08) * Self.within((1 - along) / 0.22))
  }
}
