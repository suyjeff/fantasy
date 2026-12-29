import SwiftUI

/// Up or down, beside a figure that says by how much or to what: a small triangle with round corners, in the figure's colour.
public struct Caret: View {
  private let isUp: Bool
  @ScaledMetric(relativeTo: .footnote) private var scale = 1.0

  public init(up isUp: Bool) { self.isUp = isUp }

  public var body: some View {
    RoundTriangle().rotation(.degrees(isUp ? 0 : 180)).frame(width: 7.5 * scale, height: 6 * scale)
      // Level with the middle of the digits, which stand on the line.
      .alignmentGuide(.firstTextBaseline) { $0[.bottom] + 2 * scale }
      .accessibilityHidden(true)
  }
}

/// How many places somebody went up or down.
public struct Moved: View {
  private let places: Int

  public init(_ places: Int) { self.places = places }

  public var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 3) {
      Caret(up: places > 0)
      Text("\(abs(places))").textRole(.smallFigure)
    }
  }
}

/// Pointing up, each corner cut by a curve that is a third of the way along its sides.
private struct RoundTriangle: Shape {
  func path(in box: CGRect) -> Path {
    let corners = [CGPoint(x: box.midX, y: box.minY), CGPoint(x: box.maxX, y: box.maxY), CGPoint(x: box.minX, y: box.maxY)]
    func along(_ a: CGPoint, _ b: CGPoint) -> CGPoint { CGPoint(x: a.x + (b.x - a.x) * 0.3, y: a.y + (b.y - a.y) * 0.3) }
    var path = Path()
    for (at, corner) in corners.enumerated() {
      let (before, after) = (along(corner, corners[(at + 2) % 3]), along(corner, corners[(at + 1) % 3]))
      if at == 0 { path.move(to: before) } else { path.addLine(to: before) }
      path.addQuadCurve(to: after, control: corner)
    }
    path.closeSubpath()
    return path
  }
}
