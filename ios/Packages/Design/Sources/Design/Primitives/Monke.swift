import SwiftUI

/// The model's face, drawn a stroke at a time as `progress` goes from 0 to 1.
public struct Monke: View, Animatable {
  private var progress: Double
  @Environment(\.designAccent) private var accent

  public init(progress: Double = 1) { self.progress = progress }

  /// So that the strokes follow one another, and don't all grow at once.
  public nonisolated var animatableData: Double {
    get { progress }
    set { progress = newValue }
  }

  public var body: some View {
    ZStack {
      ForEach(Array(MonkeArt.strokes.enumerated()), id: \.offset) { _, stroke in
        SketchShape(stroke.path, box: CGSize(width: 200, height: 200))
          .trim(from: 0, to: drawn(from: stroke.at))
          .stroke(color(stroke.weight), style: StrokeStyle(lineWidth: stroke.weight == .faint ? 1 : 1.5, lineCap: .round, lineJoin: .round))
      }
      Eyes().trim(from: 0, to: drawn(from: 0.52)).stroke(.primary, lineWidth: 1.5)
      Nodes(hot: true).fill(Color.ink(accent.ink)).opacity(drawn(from: 0.65))
      Nodes(hot: false).fill(.primary).opacity(drawn(from: 0.76))
    }
    .aspectRatio(1, contentMode: .fit)
    .accessibilityHidden(true)
  }

  /// How much of a stroke is there: each takes a quarter of the whole.
  private func drawn(from start: Double) -> Double { min(1, max(0, (progress - start) / 0.24)) }
  private func color(_ weight: MonkeArt.Stroke.Weight) -> Color {
    switch weight {
    case .ink: .primary
    case .faint: .primary.opacity(0.3)
    case .hot: .ink(accent.ink)
    }
  }
}

/// First place's crown.
public struct Crown: View {
  public init() {}

  public var body: some View {
    SketchShape(MonkeArt.crown, box: CGSize(width: 32, height: 24))
      .fill(Color.ink(.warn))
      .aspectRatio(32 / 24, contentMode: .fit)
      .accessibilityHidden(true)
  }
}

/// Last place's mark, which draws itself as it comes in.
public struct Pile: View {
  @State private var drawn = 0.0
  @Environment(\.accessibilityReduceMotion) private var reduce

  public init() {}

  public var body: some View {
    Strokes(progress: reduce ? 1 : drawn)
      .aspectRatio(64 / 60, contentMode: .fit)
      .accessibilityHidden(true)
      .onAppear { withAnimation(.linear(duration: 0.7)) { drawn = 1 } }
  }

  private struct Strokes: View, Animatable {
    var progress: Double
    nonisolated var animatableData: Double {
      get { progress }
      set { progress = newValue }
    }

    var body: some View {
      ZStack {
        ForEach(Array(MonkeArt.pile.enumerated()), id: \.offset) { _, stroke in
          SketchShape(stroke.path, box: CGSize(width: 64, height: 60))
            .trim(from: 0, to: min(1, max(0, (progress - stroke.at) / 0.24)))
            .stroke(stroke.weight == .hot ? Color.ink(.down) : .primary.opacity(stroke.weight == .faint ? 0.4 : 1), style: StrokeStyle(lineWidth: 1.5, lineCap: .round, lineJoin: .round))
        }
      }
    }
  }
}

private struct Nodes: Shape {
  let hot: Bool

  func path(in rect: CGRect) -> Path {
    let scale = rect.width / 200
    return Path { path in
      for node in MonkeArt.nodes where node.hot == hot {
        path.addRect(CGRect(x: (node.at.x - 2) * scale, y: (node.at.y - 2) * scale, width: 4 * scale, height: 4 * scale))
      }
    }
  }
}

private struct Eyes: Shape {
  func path(in rect: CGRect) -> Path {
    let scale = rect.width / 200
    return Path { path in
      for eye in MonkeArt.eyes {
        let radius = eye.radius
        path.addEllipse(in: CGRect(x: (eye.center.x - radius) * scale, y: (eye.center.y - radius) * scale, width: radius * 2 * scale, height: radius * 2 * scale))
      }
    }
  }
}

private struct SketchShape: Shape {
  let steps: [Sketch.Step]
  let box: CGSize

  init(_ path: String, box: CGSize) {
    steps = Sketch(path)?.steps ?? []
    self.box = box
  }

  func path(in rect: CGRect) -> Path {
    func at(_ point: Sketch.Point) -> CGPoint { CGPoint(x: point.x / box.width * rect.width, y: point.y / box.height * rect.height) }
    return Path { path in
      for step in steps {
        switch step {
        case .move(let to): path.move(to: at(to))
        case .line(let to): path.addLine(to: at(to))
        case .curve(let a, let b, let to): path.addCurve(to: at(to), control1: at(a), control2: at(b))
        case .close: path.closeSubpath()
        }
      }
    }
  }
}
