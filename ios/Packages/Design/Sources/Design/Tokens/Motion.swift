import SwiftUI

/// The motion tokens (plans/ios/PLAN.md, section 11). The fourth, `stage`, is the reveal's own keyframes.
extension Animation {
  /// Anything changing place or size.
  public static let move = Animation.spring(duration: 0.3, bounce: 0)
  /// One drawing turning into another while something loads, slowly enough to be seen. Nothing waits for it.
  static let swap = Animation.spring(duration: 0.45, bounce: 0)
  /// Bars, meters and reordered rows, where overshooting would misstate a value.
  public static let settle = Animation.spring(duration: 0.3, bounce: 0)
  /// Something falling to where it lies: quick, and only just past it and back.
  public static let drop = Animation.spring(duration: 0.42, bounce: 0.2)
  /// The way it goes sideways as it lands.
  public static let tuck = Animation.spring(duration: 0.38, bounce: 0)
  /// Content with no counterpart in what replaces it.
  public static let fade = Animation.easeOut(duration: 0.12)
}

extension AnyTransition {
  /// One thing turning into another in the same place: the old shrinks into a blur and the new comes out of it.
  static var morph: AnyTransition { .modifier(active: Blurred(share: 1), identity: Blurred(share: 0)) }
}

private struct Blurred: ViewModifier {
  let share: Double

  func body(content: Content) -> some View { content.scaleEffect(1 - 0.6 * share).blur(radius: 5 * share).opacity(1 - share) }
}

extension View {
  /// Words that change where they stand turn into the new ones, a letter at a time, as figures do. With Reduce Motion they cut.
  public func morphs(_ words: String) -> some View { contentTransition(.numericText()).motion(.move, value: words) }

  /// Animates a change with a token, or cuts to the end state with Reduce Motion.
  public func motion<Value: Equatable>(_ token: Animation, value: Value) -> some View {
    modifier(Motion(token: token, value: value))
  }

  /// A tint that fades when `points` go up: who just scored. A correction downward gets none, nor does another player taking
  /// the row (`id`), and there is none with Reduce Motion.
  public func scores<ID: Equatable>(_ points: Double?, of id: ID) -> some View {
    modifier(Scores(now: Scored(id: id, points: points)))
  }
}

private struct Motion<Value: Equatable>: ViewModifier {
  let token: Animation
  let value: Value
  @Environment(\.accessibilityReduceMotion) private var reduce

  func body(content: Content) -> some View {
    content.animation(reduce ? nil : token, value: value)
  }
}

private struct Scored<ID: Equatable>: Equatable {
  let id: ID
  let points: Double?
}

private struct Scores<ID: Equatable>: ViewModifier {
  let now: Scored<ID>
  /// How many times he has, which starts the tint again.
  @State private var times = 0
  @Environment(\.accessibilityReduceMotion) private var reduce

  func body(content: Content) -> some View {
    content
      .keyframeAnimator(initialValue: 0.0, trigger: times) { view, tint in
        view.background { Rectangle().fill(Ink.up.opacity(tint)).padding(.horizontal, -Card.inset) }
      } keyframes: { _ in
        KeyframeTrack {
          LinearKeyframe(0.14, duration: 0.12)
          LinearKeyframe(0.14, duration: 0.4)
          LinearKeyframe(0, duration: 1)
        }
      }
      .onChange(of: now) { old, new in
        guard !reduce, old.id == new.id, let before = old.points, let after = new.points, after > before else { return }
        times += 1
      }
  }
}
