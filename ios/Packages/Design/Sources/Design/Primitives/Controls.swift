import SwiftUI

/// Something that is on or off: glass that slides over a track in the theme's colour. All of its row answers.
public struct Switch<Label: View>: View {
  @Binding private var isOn: Bool
  private let label: Label
  @Environment(\.colorSchemeContrast) private var contrast

  public init(isOn: Binding<Bool>, @ViewBuilder label: () -> Label) {
    _isOn = isOn
    self.label = label()
  }

  public var body: some View {
    Button {
      isOn.toggle()
    } label: {
      HStack(spacing: 12) {
        label.frame(maxWidth: .infinity, alignment: .leading)
        track
      }
      .frame(minHeight: 44)
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .accessibilityRepresentation { Toggle(isOn: $isOn) { label } }
    .motion(.move, value: isOn)
    .feels(.toggle, isOn)
  }

  private var track: some View {
    Capsule().fill(isOn ? AnyShapeStyle(Ink.hero) : AnyShapeStyle(Ink.words.opacity(0.14)))
      .overlay { if contrast == .increased { Capsule().strokeBorder(Ink.words.opacity(0.6), lineWidth: 1) } }
      .frame(width: 62, height: 30)
      .overlay(alignment: isOn ? .trailing : .leading) { Thumb().frame(width: 37, height: 24).padding(3) }
  }
}

/// A value along a line, held by a piece of glass. The system's own slider lies over it, unseen, and does the work: its
/// gestures, its keys and what VoiceOver does with it.
public struct ValueSlider: View {
  private let name: String
  @Binding private var value: Double
  private let range: ClosedRange<Double>
  private let step: Double
  private let said: String
  private let held: (Bool) -> Void
  @State private var isHeld = false

  /// `said` is the value as VoiceOver says it. `held` is told when a finger takes it and lets it go.
  public init(_ name: String, value: Binding<Double>, in range: ClosedRange<Double>, step: Double, said: String, held: @escaping (Bool) -> Void = { _ in }) {
    self.name = name
    _value = value
    (self.range, self.step, self.said, self.held) = (range, step, said, held)
  }

  public var body: some View {
    Slider(value: $value, in: range, step: step) {
      Text(name)
    } onEditingChanged: { now in
      isHeld = now
      held(now)
    }
    // Nearly nothing: at nothing it wouldn't answer a touch.
    .opacity(0.02)
    .frame(minHeight: 44)
    .accessibilityValue(said)
    .background { drawn.accessibilityHidden(true) }
  }

  private var drawn: some View {
    GeometryReader { space in
      let thumb: CGFloat = 38, run = max(0, space.size.width - thumb)
      let span = range.upperBound - range.lowerBound, share = span > 0 ? min(1, max(0, (value - range.lowerBound) / span)) : 0
      let x = run * share
      ZStack(alignment: .leading) {
        Capsule().fill(Ink.words.opacity(0.14)).frame(height: 8)
        Capsule().fill(Ink.hero).frame(width: x + thumb / 2, height: 8)
        Thumb().frame(width: thumb, height: 26).scaleEffect(isHeld ? 1.16 : 1).offset(x: x)
      }
      .frame(maxHeight: .infinity)
      .motion(.move, value: isHeld)
    }
  }
}

/// What a finger moves: clear enough to see the colour through, with an edge to find it by.
private struct Thumb: View {
  var body: some View {
    Capsule().fill(.white.opacity(0.72))
      .glassEffect(.regular, in: Capsule())
      .overlay { Capsule().strokeBorder(LinearGradient(colors: [.white, .white.opacity(0.5)], startPoint: .top, endPoint: .bottom), lineWidth: 1) }
      .shadow(color: .black.opacity(0.18), radius: 4, y: 2)
  }
}
