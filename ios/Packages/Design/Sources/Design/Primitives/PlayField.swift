import SwiftUI

/// A football field with a dot where each play ended, yours scored at the right and the other team's at the left, and a score's
/// kind on it. A finger on the field picks the nearest, which is ringed and has its path drawn.
public struct PlayField: View {
  private let marks: [FieldMark]
  private let said: String
  private let isPlain: Bool
  @Binding private var picked: String?

  /// `said` is the field in words. A plain one has a line every ten yards and no more, for a card among others.
  public init(_ marks: [FieldMark], picked: Binding<String?>, isPlain: Bool = false, said: String) {
    self.marks = marks
    self.isPlain = isPlain
    self.said = said
    _picked = picked
  }

  public var body: some View {
    GeometryReader { space in
      let lines = Self.lines(space.size)
      ZStack(alignment: .topLeading) {
        Turf(isPlain: isPlain)
        if let chosen {
          let path = PlayPath(from: on(chosen.from, lines), to: on(chosen.to, lines))
          path.stroke(Grass.picked.color, style: StrokeStyle(lineWidth: 2.5, lineCap: .round, dash: [5, 5]))
          Arrowhead(of: path).fill(Grass.picked.color)
          Arrowhead(of: path).stroke(Grass.picked.color, style: StrokeStyle(lineWidth: 1.5, lineJoin: .round))
        }
        // The oldest first, so that the newest lies on top, and the picked one over all.
        ForEach(marks.reversed().filter { $0.id != chosen?.id }) { dot($0, lines) }
        if let chosen { dot(chosen, lines, picked: true) }
      }
      .contentShape(Rectangle())
      .gesture(SpatialTapGesture().onEnded { pick(at: $0.location, lines, isTap: true) })
      .gesture(SidewaysPan(isEnabled: true) { pan in if !pan.isOver { pick(at: CGPoint(x: pan.now, y: pan.height), lines, isTap: false) } })
    }
    .aspectRatio(FieldMark.shape, contentMode: .fit)
    .feels(.tick, picked)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(said)
    .accessibilityAddTraits(.isStaticText)
    .accessibilityIdentifier("field")
  }

  /// The grass goes on past the outer line, whose corners are the field's own less that.
  fileprivate static let (radius, verge): (CGFloat, CGFloat) = (26, 9)
  fileprivate static func lines(_ size: CGSize) -> CGRect { CGRect(origin: .zero, size: size).insetBy(dx: verge, dy: verge) }

  private var chosen: FieldMark? { marks.first { $0.id == picked } }
  private func on(_ place: FieldMark.Place, _ lines: CGRect) -> CGPoint { CGPoint(x: lines.minX + place.x * lines.width, y: lines.minY + place.y * lines.height) }

  private func dot(_ mark: FieldMark, _ lines: CGRect, picked: Bool = false) -> some View {
    Dot(ink: mark.isMine ? .hero : .rival, across: picked ? 20 : mark.isScore ? 16 : 10, icon: picked || mark.isScore ? mark.icon : nil)
      .overlay {
        if picked {
          // Dark round it, since it may lie on an end zone as pale as it is.
          Circle().strokeBorder(Grass.ink.color, lineWidth: 4.5).padding(-5)
          Circle().strokeBorder(Grass.picked.color, lineWidth: 2.5).padding(-4)
        }
      }
      .position(on(mark.to, lines))
  }

  private func pick(at point: CGPoint, _ lines: CGRect, isTap: Bool) {
    guard lines.width > 0, lines.height > 0 else { return }
    let place = FieldMark.Place((point.x - lines.minX) / lines.width, (point.y - lines.minY) / lines.height)
    if let found = FieldMark.nearest(marks, to: place, picked: picked, isTap: isTap), found.id != picked { picked = found.id }
  }
}

/// In its side's colour, with an edge round it that finds it on the grass.
private struct Dot: View {
  let ink: Ink
  let across: CGFloat
  var icon: Icon?

  var body: some View {
    Circle().fill(ink).frame(width: across, height: across)
      .overlay { if let icon { IconImage(icon, size: across * 0.72).foregroundStyle(Edge(of: ink)) } }
      .padding(1.5)
      .background { Circle().fill(Edge(of: ink)) }
      .dynamicTypeSize(.large)
  }
}

private struct Edge: ShapeStyle {
  let of: Ink

  func resolve(in environment: EnvironmentValues) -> Color {
    Grass.edge(of: environment.theme.color(of, in: Look(dark: environment.colorScheme == .dark, high: environment.colorSchemeContrast == .increased))).color
  }
}

/// The field itself, as it would be drawn: grass mown in stripes, chalk lines, and an end zone in each side's colour.
private struct Turf: View {
  let isPlain: Bool
  @Environment(\.theme) private var theme

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: PlayField.radius, style: .continuous), mown = Grass.mown(theme)
    GeometryReader { space in
      let lines = PlayField.lines(space.size), yard = lines.width / 120, chalk = Grass.chalk.color
      ZStack(alignment: .topLeading) {
        mown.0.color
        // Every other ten yards, the last as far as the edge.
        ForEach(0..<6, id: \.self) { stripe in
          mown.1.color.frame(width: 10 * yard + (stripe == 5 ? lines.minX : 0)).offset(x: lines.minX + CGFloat(stripe * 20 + 10) * yard)
        }
        HStack(spacing: 0) {
          Rectangle().fill(Ink.rival).frame(width: 10 * yard)
          Spacer(minLength: 0)
          Rectangle().fill(Ink.hero).frame(width: 10 * yard)
        }
        .frame(width: lines.width, height: lines.height)
        .clipShape(RoundedRectangle(cornerRadius: PlayField.radius - PlayField.verge, style: .continuous))
        .offset(x: lines.minX, y: lines.minY)
        YardLines(lines: lines, isPlain: isPlain).stroke(chalk.opacity(isPlain ? 0.32 : 0.5), lineWidth: 1)
        Border(lines: lines).stroke(chalk, style: StrokeStyle(lineWidth: 2, lineJoin: .round))
        ForEach(isPlain ? 0..<0 : 1..<10, id: \.self) { ten in
          Text("\(ten <= 5 ? ten * 10 : (10 - ten) * 10)")
            .lettering(11)
            .foregroundStyle(.white)
            .fixedSize()
            .position(x: lines.minX + CGFloat(10 + ten * 10) * yard, y: lines.maxY - 12)
        }
      }
      .clipShape(shape)
    }
  }
}

/// The outer line and the two goal lines.
private struct Border: Shape {
  let lines: CGRect

  func path(in _: CGRect) -> Path {
    var path = Path(roundedRect: lines, cornerRadius: PlayField.radius - PlayField.verge, style: .continuous)
    for yards in [10.0, 110] {
      let x = lines.minX + yards * lines.width / 120
      path.move(to: CGPoint(x: x, y: lines.minY))
      path.addLine(to: CGPoint(x: x, y: lines.maxY))
    }
    return path
  }
}

/// A line every ten yards, as far as its number, and the marks for each yard between them: at the sides, and where the league
/// paints the hashes, 70 feet 9 inches in from each side of 160.
private struct YardLines: Shape {
  let lines: CGRect
  let isPlain: Bool

  func path(in _: CGRect) -> Path {
    var path = Path()
    for yard in 1..<100 {
      let x = lines.minX + CGFloat(10 + yard) * lines.width / 120
      if yard.isMultiple(of: 10) {
        path.move(to: CGPoint(x: x, y: lines.minY))
        path.addLine(to: CGPoint(x: x, y: isPlain ? lines.maxY : lines.maxY - 21))
      } else if yard.isMultiple(of: 2), !isPlain {
        for y in [lines.minY + 3, lines.minY + lines.height * 0.442 - 1.5, lines.minY + lines.height * 0.558 - 1.5] {
          path.move(to: CGPoint(x: x, y: y))
          path.addLine(to: CGPoint(x: x, y: y + 3))
        }
      }
    }
    return path
  }
}

/// From where the ball was to just short of where the play ended, bent as a ball in the air is.
private struct PlayPath: Shape {
  let from: CGPoint
  let to: CGPoint

  private var over: CGPoint { CGPoint(x: (from.x + to.x) / 2, y: max(-6, min(from.y, to.y) - abs(to.x - from.x) * 0.16)) }
  /// The way it comes in.
  var angle: CGFloat { atan2(to.y - over.y, to.x - over.x) }
  /// Clear of the dot and its ring, unless the play is shorter than that.
  var end: CGPoint {
    let back = min(20, hypot(to.x - over.x, to.y - over.y) * 0.8)
    return CGPoint(x: to.x - cos(angle) * back, y: to.y - sin(angle) * back)
  }

  func path(in _: CGRect) -> Path {
    var path = Path()
    path.move(to: from)
    path.addQuadCurve(to: end, control: over)
    return path
  }
}

private struct Arrowhead: Shape {
  let of: PlayPath

  func path(in _: CGRect) -> Path {
    let (end, angle) = (of.end, of.angle)
    var path = Path()
    path.move(to: CGPoint(x: end.x + cos(angle) * 6, y: end.y + sin(angle) * 6))
    for side in [2.5, -2.5] { path.addLine(to: CGPoint(x: end.x + cos(angle + side) * 6, y: end.y + sin(angle + side) * 6)) }
    path.closeSubpath()
    return path
  }
}

/// Whose dots are whose, each over the end it scores at.
public struct FieldKey: View {
  private let theirs: String
  private let mine: String

  public init(theirs: String, mine: String) { (self.theirs, self.mine) = (theirs, mine) }

  public var body: some View {
    HStack(spacing: 16) {
      HStack(spacing: 6) {
        Dot(ink: .rival, across: 10)
        Text(theirs)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      HStack(spacing: 6) {
        Text(mine)
        Dot(ink: .hero, across: 10)
      }
      .frame(maxWidth: .infinity, alignment: .trailing)
    }
    .textRole(.detail)
    .foregroundStyle(Ink.words)
    .lineLimit(1)
    .accessibilityHidden(true)
  }
}
