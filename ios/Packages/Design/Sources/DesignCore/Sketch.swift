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

/// The model's face, from the web app's reveal (src/shared/ui/RevealArt.tsx), in a 200 by 200 box.
public enum MonkeArt {
  public struct Stroke: Sendable {
    public enum Weight: Sendable { case ink, faint, hot }
    public let path: String
    public let weight: Weight
    /// When it starts being drawn, from 0 to 1 of the whole.
    public let at: Double
    init(_ path: String, _ at: Double, _ weight: Weight = .ink) { (self.path, self.at, self.weight) = (path, at, weight) }
  }
  public static let strokes: [Stroke] = [
    Stroke("M100 15C146.4 15 184 52.6 184 99C184 145.4 146.4 183 100 183C53.6 183 16 145.4 16 99C16 52.6 53.6 15 100 15", 0, .faint),
    Stroke("M100 6V194", 0.04, .faint), Stroke("M22 98H178", 0.08, .faint),
    Stroke("M100 18C116 18 132 24 142 36C152 48 158 64 160 82C162 100 160 114 156 126C150 144 140 158 126 170C118 177 110 182 100 182C90 182 82 177 74 170C60 158 50 144 44 126C40 114 38 100 40 82C42 64 48 48 58 36C68 24 84 18 100 18Z", 0.1),
    Stroke("M80 28C88 21 112 21 120 28", 0.28),
    Stroke("M42 92C32 90 27 98 28 106C29 114 35 118 42 116", 0.31), Stroke("M158 92C168 90 173 98 172 106C171 114 165 118 158 116", 0.31),
    Stroke("M54 84C62 70 82 66 100 74C118 66 138 70 146 84", 0.38), Stroke("M58 90C68 80 84 78 100 84C116 78 132 80 142 90", 0.42),
    Stroke("M64 92C62 106 64 118 70 128C76 137 86 141 100 141C114 141 124 137 130 128C136 118 138 106 136 92", 0.46, .faint),
    Stroke("M94 103C93 109 92 113 88 117", 0.56), Stroke("M106 103C107 109 108 113 112 117", 0.56),
    Stroke("M84 123C84 115 91 111 100 111C109 111 116 115 116 123C116 130 109 133 100 133C91 133 84 130 84 123Z", 0.59),
    Stroke("M89 122C89 118 97 118 97 122C97 126 89 126 89 122M103 122C103 118 111 118 111 122C111 126 103 126 103 122", 0.65),
    Stroke("M66 132C68 156 84 170 100 170C116 170 132 156 134 132", 0.68),
    Stroke("M80 152C90 158 110 158 120 152", 0.73, .hot), Stroke("M92 164C96 166 104 166 108 164", 0.76),
    // The span between the eyes, measured.
    Stroke("M82 106V112M118 106V112M82 109H118", 0.76, .hot),
  ]
  /// Circles: the eyes and nostrils, and the measured points in them.
  public static let eyes: [(center: Sketch.Point, radius: Double)] = [(.init(82, 98), 5.5), (.init(118, 98), 5.5)]
  /// The points measured on it, as small squares: the eyes' own are in the accent.
  public static let nodes: [(at: Sketch.Point, hot: Bool)] = [
    (.init(82, 98), true), (.init(118, 98), true), (.init(100, 122), false), (.init(80, 152), false), (.init(120, 152), false),
  ]
  /// Last place's mark, in a 64 by 60 box: a pile in three tiers, sad about it.
  public static let pile: [Stroke] = [
    Stroke("M6 45H58", 0, .faint),
    Stroke("M16 45H48C50.5 45 51.5 42.5 50.5 40.5C49.5 38 47 37 44.5 37H19.5C17 37 14.5 38 13.5 40.5C12.5 42.5 13.5 45 16 45Z", 0.05),
    Stroke("M19.5 37C17.5 37 16.5 35 17.5 33C18.5 31 20.5 30 23 30H41C43.5 30 45.5 31 46.5 33C47.5 35 46.5 37 44.5 37", 0.2),
    Stroke("M23 30C22 28 23 25 26 24C29 23 31 22.5 32 20.5C33 18.5 34 17.5 36 18.5C38 19.5 38.5 21.5 37.5 23.5C40 24 41.5 26 41 30", 0.35),
    Stroke("M32 20.5C31 18.5 32 16 34.5 15", 0.5),
    Stroke("M25.5 34.5C26.5 33.3 28.5 33.3 29.5 34.5M34.5 34.5C35.5 33.3 37.5 33.3 38.5 34.5", 0.6, .hot),
    Stroke("M28.5 41C30.5 39.5 33.5 39.5 35.5 41", 0.7, .hot),
    Stroke("M21 14C19 12.5 23 11 21 9.5C19 8 23 6.5 21 5", 0.7, .faint), Stroke("M27 11C25 9.5 29 8 27 6.5C25 5 29 3.5 27 2", 0.73, .faint),
    Stroke("M45 14C43 12.5 47 11 45 9.5C43 8 47 6.5 45 5", 0.76, .faint),
  ]
  /// The crown on first place, in a 32 by 24 box.
  public static let crown = "M5 20V9.5L10.75 14.25L16 6L21.25 14.25L27 9.5V20Z"
}
