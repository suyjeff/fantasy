import SwiftUI

/// An NFL team as its home jersey, drawn and not fetched, with a number or a blank chest. Without a team it is grey: a bye.
/// A team's defense keeps the logo (`FacePicture`), so that a jersey is always a game or a team and never a player.
public struct Jersey: View {
  private let team: String?
  private let number: String?
  private let size: CGFloat
  @ScaledMetric(relativeTo: .body) private var scale = 1.0
  @Environment(\.colorScheme) private var scheme
  @Environment(\.ground) private var ground

  public init(_ team: String?, number: String? = nil, size: CGFloat = 44) { (self.team, self.number, self.size) = (team, number, size) }

  public var body: some View {
    let side = size * scale, cloth = team.flatMap(TeamColor.jersey)
    ZStack {
      if let cloth {
        JerseyShape().fill(cloth.body.color)
        JerseyTrim(trim: cloth.trim.color).clipShape(JerseyShape())
        // Dark cloth on a dark card has an edge of its own, and so has any on its own team's colour.
        if ground.isFilled || scheme == .dark { JerseyShape().stroke(.white.opacity(ground.isFilled ? 0.6 : 0.28), lineWidth: side / 48) }
      } else {
        JerseyShape().fill(Ink.words.opacity(0.12))
      }
      if let number {
        Text(number).lettering(side * 0.4).foregroundStyle(cloth.map { AnyShapeStyle($0.number.color) } ?? AnyShapeStyle(Ink.detail))
          .lineLimit(1).fixedSize().offset(y: side * 0.09)
      }
    }
    .frame(width: side, height: side)
    .accessibilityHidden(true)
  }
}

/// Wide at the shoulders, short in the sleeve and straight down, as over pads. Drawn in a square of 48.
private struct JerseyShape: Shape {
  func path(in rect: CGRect) -> Path {
    var path = Path()
    path.move(to: CGPoint(x: 17, y: 4.6))
    path.addLine(to: CGPoint(x: 9.2, y: 6.7))
    path.addCurve(to: CGPoint(x: 2.2, y: 14.6), control1: CGPoint(x: 5, y: 7.9), control2: CGPoint(x: 2.9, y: 10.6))
    path.addLine(to: CGPoint(x: 1.3, y: 20))
    path.addQuadCurve(to: CGPoint(x: 2.3, y: 21.6), control: CGPoint(x: 1.2, y: 21.2))
    path.addLine(to: CGPoint(x: 7.9, y: 23.2))
    path.addQuadCurve(to: CGPoint(x: 9.6, y: 22.2), control: CGPoint(x: 9.2, y: 23.5))
    path.addLine(to: CGPoint(x: 10.1, y: 20.3))
    path.addLine(to: CGPoint(x: 10.1, y: 41.4))
    path.addQuadCurve(to: CGPoint(x: 11.6, y: 43.3), control: CGPoint(x: 10.1, y: 42.9))
    path.addCurve(to: CGPoint(x: 36.4, y: 43.3), control1: CGPoint(x: 19.8, y: 45), control2: CGPoint(x: 28.2, y: 45))
    path.addQuadCurve(to: CGPoint(x: 37.9, y: 41.4), control: CGPoint(x: 37.9, y: 42.9))
    path.addLine(to: CGPoint(x: 37.9, y: 20.3))
    path.addLine(to: CGPoint(x: 38.4, y: 22.2))
    path.addQuadCurve(to: CGPoint(x: 40.1, y: 23.2), control: CGPoint(x: 38.8, y: 23.5))
    path.addLine(to: CGPoint(x: 45.7, y: 21.6))
    path.addQuadCurve(to: CGPoint(x: 46.7, y: 20), control: CGPoint(x: 46.8, y: 21.2))
    path.addLine(to: CGPoint(x: 45.8, y: 14.6))
    path.addCurve(to: CGPoint(x: 38.8, y: 6.7), control1: CGPoint(x: 45.1, y: 10.6), control2: CGPoint(x: 43, y: 7.9))
    path.addLine(to: CGPoint(x: 31, y: 4.6))
    path.addCurve(to: CGPoint(x: 17, y: 4.6), control1: CGPoint(x: 28.4, y: 6.1), control2: CGPoint(x: 19.6, y: 6.1))
    path.closeSubpath()
    return path.applying(CGAffineTransform(translationX: rect.minX, y: rect.minY).scaledBy(x: rect.width / 48, y: rect.height / 48))
  }
}

/// Its sleeves' stripes, its collar and its seams, which `JerseyShape` cuts to size.
private struct JerseyTrim: View {
  let trim: Color

  var body: some View {
    GeometryReader { space in
      let unit = space.size.width / 48
      let line = { (points: [(CGFloat, CGFloat)]) in
        Path { path in path.addLines(points.map { CGPoint(x: $0.0 * unit, y: $0.1 * unit) }) }
      }
      line([(10.1, 20), (10.1, 44)]).stroke(.black.opacity(0.16), lineWidth: 1.6 * unit)
      line([(37.9, 20), (37.9, 44)]).stroke(.black.opacity(0.16), lineWidth: 1.6 * unit)
      line([(0.6, 14.6), (11.6, 17.8)]).stroke(trim, lineWidth: 2.9 * unit)
      line([(47.4, 14.6), (36.4, 17.8)]).stroke(trim, lineWidth: 2.9 * unit)
      line([(17.6, 3.2), (24, 11.2), (30.4, 3.2)]).fill(.black.opacity(0.28))
      line([(15.6, 3.2), (24, 13.6), (32.4, 3.2)]).stroke(trim, style: StrokeStyle(lineWidth: 3 * unit, lineJoin: .round))
    }
  }
}
