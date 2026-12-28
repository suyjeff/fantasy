import SwiftUI

/// A football field with a dot where each play ended, yours scored at the right and the other team's at the left. A finger on it
/// picks the nearest, whose path is drawn.
public struct PlayField: View {
  private let marks: [FieldMark]
  private let said: String
  @Binding private var picked: String?

  /// `said` is the field in words.
  public init(_ marks: [FieldMark], picked: Binding<String?>, said: String) {
    self.marks = marks
    self.said = said
    _picked = picked
  }

  public var body: some View {
    GeometryReader { space in
      let size = space.size
      ZStack(alignment: .topLeading) {
        Turf()
        if let chosen { PlayPath(from: chosen.from, to: chosen.to).stroke(chosen.ink, style: StrokeStyle(lineWidth: 3, lineCap: .round)) }
        // The oldest first, so that the newest lies on top, and the picked one over all.
        ForEach(marks.reversed().filter { $0.id != chosen?.id }) { dot($0, size) }
        if let chosen { dot(chosen, size, picked: true) }
      }
      .contentShape(Rectangle())
      .gesture(SpatialTapGesture().onEnded { pick(at: $0.location, size, isTap: true) })
      .gesture(SidewaysPan(isEnabled: true) { pan in if !pan.isOver { pick(at: CGPoint(x: pan.now, y: pan.height), size, isTap: false) } })
    }
    .aspectRatio(FieldMark.shape, contentMode: .fit)
    .feels(.tick, picked)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(said)
    .accessibilityAddTraits(.isStaticText)
    .accessibilityIdentifier("field")
  }

  private var chosen: FieldMark? { marks.first { $0.id == picked } }

  private func dot(_ mark: FieldMark, _ size: CGSize, picked: Bool = false) -> some View {
    Dot(ink: mark.ink, edge: mark.edge, across: picked ? 16 : mark.isScore ? 12 : 8, ring: picked ? 2.5 : 1.5)
      .position(x: mark.to.x * size.width, y: mark.to.y * size.height)
  }

  private func pick(at point: CGPoint, _ size: CGSize, isTap: Bool) {
    guard size.width > 0, size.height > 0 else { return }
    let place = FieldMark.Place(point.x / size.width, point.y / size.height)
    if let found = FieldMark.nearest(marks, to: place, picked: picked, isTap: isTap), found.id != picked { picked = found.id }
  }
}

extension FieldMark {
  fileprivate var ink: Ink { isMine ? .hero : .rival }
  fileprivate var edge: Ink { isMine ? .onHero : .onRival }
}

/// In its side's colour, with an edge round it in what is written on that, which finds a pale one on a pale field. The edge is
/// outside, so that a white one doesn't make a dot smaller than a dark one does.
private struct Dot: View {
  let ink: Ink
  let edge: Ink
  let across: CGFloat
  let ring: CGFloat

  var body: some View {
    Circle().fill(ink).frame(width: across, height: across).padding(ring).background { Circle().fill(edge) }
  }
}

/// The field itself: a box with a line every ten yards, and an end zone in each side's colour.
private struct Turf: View {
  var body: some View {
    let shape = RoundedRectangle(cornerRadius: 14, style: .continuous)
    GeometryReader { space in
      let yard = space.size.width / 120
      ZStack(alignment: .topLeading) {
        shape.fill(Ink.box)
        HStack(spacing: 0) {
          Rectangle().fill(Ink.rival.opacity(0.4)).frame(width: 10 * yard)
          Spacer(minLength: 0)
          Rectangle().fill(Ink.hero.opacity(0.4)).frame(width: 10 * yard)
        }
        YardLines().stroke(Ink.words.opacity(0.14), lineWidth: 1)
        ForEach(1..<10, id: \.self) { ten in
          Text("\(ten <= 5 ? ten * 10 : (10 - ten) * 10)")
            .lettering(11)
            .foregroundStyle(Ink.detail)
            .fixedSize()
            .position(x: CGFloat(10 + ten * 10) * yard, y: space.size.height - 11)
        }
      }
      .clipShape(shape)
    }
  }
}

/// A line every ten yards from goal to goal, and between them the hash marks, five yards apart.
private struct YardLines: Shape {
  func path(in rect: CGRect) -> Path {
    var path = Path()
    let yard = rect.width / 120
    for five in 0...20 {
      let x = rect.minX + (10 + CGFloat(five) * 5) * yard
      if five.isMultiple(of: 2) {
        path.move(to: CGPoint(x: x, y: rect.minY))
        path.addLine(to: CGPoint(x: x, y: rect.maxY))
      } else {
        // Where the league paints them: 70 feet 9 inches in from each side of 160.
        for share in [0.442, 0.558] {
          path.move(to: CGPoint(x: x, y: rect.minY + rect.height * share - 3))
          path.addLine(to: CGPoint(x: x, y: rect.minY + rect.height * share + 3))
        }
      }
    }
    return path
  }
}

/// From where the ball was to where the play ended, bent as a ball in the air is.
private struct PlayPath: Shape {
  let from: FieldMark.Place
  let to: FieldMark.Place

  func path(in rect: CGRect) -> Path {
    func on(_ place: FieldMark.Place) -> CGPoint { CGPoint(x: rect.minX + place.x * rect.width, y: rect.minY + place.y * rect.height) }
    let (start, end) = (on(from), on(to))
    let top = min(start.y, end.y) - abs(end.x - start.x) * 0.16
    var path = Path()
    path.move(to: start)
    path.addQuadCurve(to: end, control: CGPoint(x: (start.x + end.x) / 2, y: max(rect.minY - 12, top)))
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
        Dot(ink: .rival, edge: .onRival, across: 10, ring: 1.5)
        Text(theirs)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      HStack(spacing: 6) {
        Text(mine)
        Dot(ink: .hero, edge: .onHero, across: 10, ring: 1.5)
      }
      .frame(maxWidth: .infinity, alignment: .trailing)
    }
    .textRole(.detail)
    .foregroundStyle(Ink.words)
    .lineLimit(1)
    .accessibilityHidden(true)
  }
}
