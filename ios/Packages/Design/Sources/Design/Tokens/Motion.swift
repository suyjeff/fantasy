import SwiftUI

/// The motion tokens (plans/ios/PLAN.md, section 11). The fourth, `stage`, is the reveal's own keyframes.
extension Animation {
  /// Anything changing place or size.
  public static let move = Animation.spring(duration: 0.3, bounce: 0.1)
  /// Bars, meters and reordered rows, where overshooting would misstate a value.
  public static let settle = Animation.spring(duration: 0.3, bounce: 0)
  /// Content with no counterpart in what replaces it.
  public static let fade = Animation.easeOut(duration: 0.12)
}

extension View {
  /// Animates a change with a token, or cuts to the end state with Reduce Motion.
  public func motion<Value: Equatable>(_ token: Animation, value: Value) -> some View {
    modifier(Motion(token: token, value: value))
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
