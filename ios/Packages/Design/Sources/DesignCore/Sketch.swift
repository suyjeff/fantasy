/// A line drawing's path, as an SVG spells it: M, L, H, V, C and Z, all absolute, which is what the web app's art uses.
public struct Sketch: Equatable, Sendable {
  public struct Point: Equatable, Sendable {
    public var x: Double
    public var y: Double
    public init(_ x: Double, _ y: Double) { (self.x, self.y) = (x, y) }
  }
  public enum Step: Equatable, Sendable {
    case move(Point), line(Point), curve(Point, Point, to: Point), close
  }
  public let steps: [Step]

  /// Nil for anything it can't read.
  public init?(_ d: String) {
    var steps: [Step] = [], at = Point(0, 0), start = at
    var rest = d[...]
    while let command = rest.first {
      guard "MLHVCZ".contains(command) else { return nil }
      rest.removeFirst()
      let args = rest.prefix { !$0.isLetter }
      rest = rest.dropFirst(args.count)
      let numbers = args.split { " ,".contains($0) }.map { Double($0) }
      let n = numbers.compactMap { $0 }
      guard n.count == numbers.count else { return nil }
      switch command {
      case "M" where n.count == 2:
        (at, start) = (Point(n[0], n[1]), Point(n[0], n[1]))
        steps.append(.move(at))
      case "L" where !n.isEmpty && n.count % 2 == 0:
        for i in stride(from: 0, to: n.count, by: 2) {
          at = Point(n[i], n[i + 1])
          steps.append(.line(at))
        }
      case "H" where n.count == 1, "V" where n.count == 1:
        at = command == "H" ? Point(n[0], at.y) : Point(at.x, n[0])
        steps.append(.line(at))
      case "C" where !n.isEmpty && n.count % 6 == 0:
        for i in stride(from: 0, to: n.count, by: 6) {
          at = Point(n[i + 4], n[i + 5])
          steps.append(.curve(Point(n[i], n[i + 1]), Point(n[i + 2], n[i + 3]), to: at))
        }
      case "Z" where n.isEmpty:
        at = start
        steps.append(.close)
      default: return nil
      }
    }
    self.steps = steps
  }
}
