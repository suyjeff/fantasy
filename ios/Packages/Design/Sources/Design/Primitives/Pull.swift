import SwiftUI

/// A page that is pulled down to be read again. A drawing fills as far as it is pulled, one of three and never the same twice
/// running; let go once it is whole, the page waits under it, and springs back when `read` is done. VoiceOver has it as an action
/// of the page's title: on the page it would be on every line, and each would count as something to tap.
public struct PullPage<Content: View>: View {
  private let read: @MainActor () async -> Void
  private let content: Content
  @State private var pull = Pull()
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  public init(read: @escaping @MainActor () async -> Void, @ViewBuilder content: () -> Content) {
    self.read = read
    self.content = content()
  }

  public var body: some View {
    ScrollView { content.modifier(Held(pull: pull)) }
      .background(alignment: .top) { PullView(pull: pull) }
      .onScrollGeometryChange(for: CGFloat.self) { max(0, -($0.contentOffset.y + $0.contentInsets.top)) } action: { _, over in pull.moved(to: over) }
      .onScrollPhaseChange { old, new in
        if new == .interacting { pull.taken() } else if old == .interacting { pull.letGo(calm: reduceMotion, read: read) }
      }
  }
}

/// How far a page is pulled. What the finger does moves `over`, frame by frame, and what the page does by itself is a spring on
/// `held`: the two add up, so that letting go has no seam.
@MainActor @Observable
final class Pull {
  /// Far enough for the drawing to be whole, and where the page waits.
  static let (whole, wait): (CGFloat, CGFloat) = (72, 78)

  /// `-pull ball`: always this one, for a test's picture.
  private static var one: PullArt? { UserDefaults.standard.string(forKey: "pull").flatMap(PullArt.init) }
  private(set) var art = one ?? PullArt.allCases.randomElement()!
  private(set) var over: CGFloat = 0
  private(set) var held: CGFloat = 0
  private(set) var isWhole = false
  /// The page is on its way back from waiting, or there.
  private(set) var isBack = false
  /// Since when it is being read, and since when that is over.
  private(set) var reading: Date?
  private(set) var done: Date?
  @ObservationIgnored private var isTaken = false

  func taken() {
    isTaken = true
    guard reading == nil, over < 4 else { return }
    art = Self.one ?? PullArt.allCases.filter { $0 != art }.randomElement()!
  }

  func moved(to over: CGFloat) {
    guard over != self.over else { return }
    self.over = over
    let isWhole = isTaken && reading == nil && over >= Self.whole
    guard isWhole != self.isWhole, isTaken else { return }
    withAnimation(.spring(response: 0.28, dampingFraction: 0.6)) { self.isWhole = isWhole }
    if isWhole { Feel.tick.play() }
  }

  func letGo(calm: Bool, read: @escaping @MainActor () async -> Void) {
    isTaken = false
    guard isWhole, reading == nil else { return }
    let start = Date.now
    // All at once, or what changes first takes the spring from the rest.
    withAnimation(calm ? .move : .spring(response: 0.34, dampingFraction: 0.95)) { (reading, held, isWhole) = (start, Self.wait, false) }
    Task {
      await read()
      // Long enough to be seen for what it is.
      try? await Task.sleep(for: .seconds(max(0, art.least - Date.now.timeIntervalSince(start))))
      withAnimation(calm ? .move : .spring(response: 0.36, dampingFraction: 0.62)) { (done, held, isBack) = (.now, 0, true) }
      // As the page first meets the top, before it settles there.
      try? await Task.sleep(for: .seconds(0.16))
      Feel.snap.play()
      try? await Task.sleep(for: .seconds(0.3))
      (reading, done, isBack) = (nil, nil, false)
    }
  }
}

// What springs is read on its own, in a modifier that nothing else changes, by the system's own effects. One that worked its place out
// of `held` and `over` together lost the spring: the drawing was gone at once while the page was still on its way back.
private struct Held: ViewModifier {
  let pull: Pull

  func body(content: Content) -> some View { content.offset(y: pull.held) }
}

/// The drawing, in the middle of what the page has uncovered: half of what the finger has, and half of what the page holds.
private struct PullView: View {
  let pull: Pull

  var body: some View {
    Reading(pull: pull)
      .frame(width: 80, height: 60)
      .modifier(Whole(pull: pull))
      .modifier(Under(pull: pull))
      .modifier(Back(pull: pull))
      .accessibilityHidden(true)
  }
}

private struct Reading: View {
  let pull: Pull
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  var body: some View {
    let (over, reading, done) = (pull.over, pull.reading, pull.done)
    TimelineView(.animation(paused: reading == nil)) { time in
      let since = reading.map { time.date.timeIntervalSince($0) }
      PullDrawing(
        pull.art,
        at: PullArt.Moment(
          pulled: reading == nil ? min(1, over / Pull.whole) : 1, reading: reduceMotion ? nil : since.map { max(0, $0) },
          ending: done.map { min(1, max(0, time.date.timeIntervalSince($0) / 0.16)) } ?? 0)
      )
      // Still, it breathes instead.
      .opacity(reduceMotion ? 0.65 + 0.35 * cos((since ?? 0) * 5) : 1)
    }
  }
}

/// A little larger once it is whole.
private struct Whole: ViewModifier {
  let pull: Pull
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  func body(content: Content) -> some View { content.scaleEffect(pull.isWhole && !reduceMotion ? 1.07 : 1) }
}

/// With the finger. No taller than what is uncovered, so that nothing of it is ever under the bar or a card.
private struct Under: ViewModifier {
  let pull: Pull

  func body(content: Content) -> some View {
    let over = pull.over, isOut = pull.reading != nil
    content
      .scaleEffect(isOut ? 1 : min(1, max(0.01, (over - 14) / 58)))
      .opacity(isOut ? 1 : min(1, max(0, (over - 18) / 24)))
      .offset(y: over / 2 - 30)
  }
}

/// With the page: down to where it waits, and away as it goes back.
private struct Back: ViewModifier {
  let pull: Pull

  func body(content: Content) -> some View {
    content
      .scaleEffect(pull.isBack ? 0.01 : 1)
      .opacity(pull.isBack ? 0 : 1)
      .offset(y: pull.held / 2)
  }
}

/// One of the drawings at a moment of its own: the line that is drawn, over a faint one of the whole.
public struct PullDrawing: View {
  private let art: PullArt
  private let now: PullArt.Moment

  public init(_ art: PullArt, at now: PullArt.Moment) { (self.art, self.now) = (art, now) }

  /// Round the box, for the tip of the ball and the start of the kick: a canvas cuts off what is past its edge.
  private static let room = 14.0

  public var body: some View {
    Canvas { context, size in
      let scale = min((size.width - 2 * Self.room) / PullArt.width, (size.height - 2 * Self.room) / PullArt.height)
      context.translateBy(x: (size.width - PullArt.width * scale) / 2, y: (size.height - PullArt.height * scale) / 2)
      context.scaleBy(x: scale, y: scale)
      var ball = context
      ball.translateBy(x: PullArt.lie.x, y: PullArt.lie.y)
      ball.rotate(by: .degrees(PullArt.lie.turn))

      let pen = StrokeStyle(lineWidth: PullArt.weight, lineCap: .round, lineJoin: .round)
      // Drawn as one, so that where two lines cross isn't darker.
      context.drawLayer { faint in
        faint.opacity = 0.07
        faint.drawLayer { whole in
          var turned = whole
          turned.translateBy(x: PullArt.lie.x, y: PullArt.lie.y)
          turned.rotate(by: .degrees(PullArt.lie.turn))
          for stroke in art.strokes where stroke.part == .line { whole.stroke(Drawn.path(stroke.path), with: .style(Ink.words), style: pen) }
          for stroke in art.strokes where stroke.part == .ball { turned.stroke(Drawn.path(stroke.path), with: .style(Ink.words), style: pen) }
        }
      }
      for stroke in art.strokes where stroke.part == .line || stroke.part == .ball {
        guard let shown = art.shown(stroke, at: now) else { continue }
        (stroke.part == .ball ? ball : context).stroke(Drawn.path(stroke.path).trimmedPath(from: shown.lowerBound, to: shown.upperBound), with: .style(Ink.drawn), style: pen)
      }
      if let laces = art.laces(at: now) {
        var path = Path()
        for stroke in art.strokes {
          switch stroke.part {
          case .seam:
            path.move(to: CGPoint(x: -9, y: laces.y(9)))
            path.addQuadCurve(to: CGPoint(x: 9, y: laces.y(9)), control: CGPoint(x: 0, y: 2 * laces.y(0) - laces.y(9)))
          case .tie(let x):
            path.move(to: CGPoint(x: x, y: laces.y(x, along: -PullArt.tie)))
            path.addLine(to: CGPoint(x: x, y: laces.y(x, along: PullArt.tie)))
          case .line, .ball: break
          }
        }
        ball.stroke(path, with: .style(Ink.drawn), style: StrokeStyle(lineWidth: laces.width, lineCap: .round, lineJoin: .round))
      }
      // The one thing filled, with a little of the page round it where it passes the bar.
      if let kick = art.kick(at: now) {
        var up = context
        up.translateBy(x: PullArt.width / 2, y: kick.y)
        up.rotate(by: .degrees(kick.turn))
        up.scaleBy(x: kick.scale, y: kick.scale)
        up.opacity = kick.opacity
        let kicked = Drawn.path(PullArt.kicked.ball)
        up.stroke(kicked, with: .style(Ink.page), style: StrokeStyle(lineWidth: 5, lineJoin: .round))
        up.fill(kicked, with: .style(Ink.drawn))
        up.stroke(Drawn.path(PullArt.kicked.laces), with: .style(Ink.page), style: StrokeStyle(lineWidth: 2.6, lineCap: .round))
      }
    }
    .padding(-Self.room)
  }
}

/// The drawings' paths, each read once: they are drawn again on every frame of a pull.
private nonisolated enum Drawn {
  private static let paths = Dictionary(
    (PullArt.allCases.flatMap { $0.strokes.map(\.path) } + [PullArt.kicked.ball, PullArt.kicked.laces]).map { ($0, Path(drawing: $0)) }, uniquingKeysWith: { first, _ in first })
  static func path(_ drawing: String) -> Path { paths[drawing] ?? Path() }
}

extension Path {
  /// Of a drawing in DesignCore; empty for one it can't read.
  nonisolated fileprivate init(drawing d: String) {
    self.init()
    for step in Sketch(d)?.steps ?? [] {
      switch step {
      case .move(let to): move(to: CGPoint(x: to.x, y: to.y))
      case .line(let to): addLine(to: CGPoint(x: to.x, y: to.y))
      case .curve(let a, let b, let to): addCurve(to: CGPoint(x: to.x, y: to.y), control1: CGPoint(x: a.x, y: a.y), control2: CGPoint(x: b.x, y: b.y))
      case .close: closeSubpath()
      }
    }
  }
}
