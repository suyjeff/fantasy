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

/// A value along a line, held by a piece of glass. It answers to a drag, to a tap on the line, and to VoiceOver as the system's
/// slider does.
public struct ValueSlider: View {
  private let name: String
  @Binding private var value: Double
  private let range: ClosedRange<Double>
  private let step: Double
  private let said: String
  private let held: (Bool) -> Void
  /// How far from the thumb's middle it was taken, while it is held.
  @State private var grip: CGFloat?
  @Environment(\.colorScheme) private var scheme
  @Environment(\.colorSchemeContrast) private var contrast
  private static let thumb: CGFloat = 38

  /// `said` is the value as VoiceOver says it. `held` is told when a finger takes the thumb and when it is let go.
  public init(_ name: String, value: Binding<Double>, in range: ClosedRange<Double>, step: Double, said: String, held: @escaping (Bool) -> Void = { _ in }) {
    self.name = name
    _value = value
    (self.range, self.step, self.said, self.held) = (range, step, said, held)
  }

  public var body: some View {
    GeometryReader { space in
      let run = max(1, space.size.width - Self.thumb), span = range.upperBound - range.lowerBound
      let x = span > 0 ? run * min(1, max(0, (value - range.lowerBound) / span)) : 0
      ZStack(alignment: .leading) {
        Capsule().fill(Ink.words.opacity(contrast == .increased ? 0.5 : 0.14)).frame(height: 8)
        // In the light the thumb is as white as the card, so where it stands is read off this, which some themes' colour is too pale for.
        Capsule().fill(scheme == .dark ? Ink.hero : .accent).frame(width: x + Self.thumb / 2, height: 8)
        Thumb().frame(width: Self.thumb, height: 26).scaleEffect(grip == nil ? 1 : 1.16).offset(x: x)
      }
      .frame(maxHeight: .infinity)
      .motion(.move, value: grip == nil)
      // From stop to stop. A line without them stays under the finger.
      .motion(.move, value: span > 0 && run * step / span > 12 ? value : 0)
      .contentShape(Rectangle())
      .gesture(SpatialTapGesture().onEnded { tap in
          held(true)
          move(to: tap.location.x, run)
          held(false)
        })
      .gesture(
        SidewaysPan(isEnabled: true) { drag in
          if drag.isOver {
            grip = nil
            return held(false)
          }
          if grip == nil { held(true) }
          // Taken by the thumb it stays where the finger has it, and from the line it comes to the finger.
          let off = grip ?? (abs(drag.from - x - Self.thumb / 2) <= 30 ? drag.from - x - Self.thumb / 2 : 0)
          grip = off
          move(to: drag.now - off, run)
        })
    }
    .frame(height: 44)
    .accessibilityRepresentation { Slider(value: $value, in: range, step: step) { Text(name) } onEditingChanged: { held($0) }.accessibilityValue(said) }
  }

  private func move(to x: CGFloat, _ run: CGFloat) {
    let share = min(1, max(0, (x - Self.thumb / 2) / run))
    let new = range.lowerBound + ((range.upperBound - range.lowerBound) * share / step).rounded() * step
    if new != value { value = min(range.upperBound, new) }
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
