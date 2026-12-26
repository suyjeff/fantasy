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
          .stroke(color(stroke.weight), style: StrokeStyle(lineWidth: stroke.weight == .faint ? 1 : 2.5, lineCap: .round, lineJoin: .round))
      }
      Eyes().trim(from: 0, to: drawn(from: 0.52)).stroke(.primary, lineWidth: 2.5)
      Eyes(share: 0.4).fill(Color.ink(accent.ink)).opacity(drawn(from: 0.65))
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

private struct Eyes: Shape {
  var share = 1.0

  func path(in rect: CGRect) -> Path {
    let scale = rect.width / 200
    return Path { path in
      for eye in MonkeArt.eyes {
        let radius = eye.radius * share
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
