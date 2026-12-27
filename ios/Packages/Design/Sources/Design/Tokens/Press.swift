import SwiftUI

/// How a control in the content answers a finger: at once as it lands, fading as it lifts.
public struct Press: ButtonStyle {
  enum Kind { case row, tile }
  let kind: Kind

  public func makeBody(configuration: Configuration) -> some View {
    let pressed = configuration.isPressed
    configuration.label
      .background {
        if kind == .row {
          RoundedRectangle(cornerRadius: 10, style: .continuous)
            .fill(Color.primary.opacity(pressed ? 0.08 : 0))
            .padding(.horizontal, -8)
        }
      }
      .scaleEffect(pressed && kind == .tile ? 0.97 : 1)
      .animation(pressed ? nil : .easeOut(duration: 0.2), value: pressed)
  }
}

extension View {
  /// Gives a little under a finger, at once, and comes back as it lifts.
  func pressed(_ pressed: Bool) -> some View {
    scaleEffect(pressed ? 0.96 : 1).animation(pressed ? nil : .easeOut(duration: 0.2), value: pressed)
  }
}

extension ButtonStyle where Self == Press {
  /// A row, or words alone: a wash behind them, a little past their edges.
  public static var row: Press { Press(kind: .row) }
  /// A box of its own, which gives a little.
  public static var tile: Press { Press(kind: .tile) }
}
