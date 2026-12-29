import SwiftUI
import UIKit

/// A drag to the side. One that starts up or down is never taken, so the page scrolls from anywhere on it, which it doesn't
/// under a drag of SwiftUI's own.
struct SidewaysPan: UIGestureRecognizerRepresentable {
  struct Drag {
    /// Where the finger came down and where it is, across the view.
    let from: CGFloat
    let now: CGFloat
    /// How far down the view it is.
    let height: CGFloat
    let isOver: Bool
  }

  let isEnabled: Bool
  let moved: (Drag) -> Void

  func makeCoordinator(converter: CoordinateSpaceConverter) -> Judge { Judge() }
  func makeUIGestureRecognizer(context: Context) -> UIPanGestureRecognizer {
    let pan = UIPanGestureRecognizer()
    pan.delegate = context.coordinator
    pan.isEnabled = isEnabled
    return pan
  }
  func updateUIGestureRecognizer(_ pan: UIPanGestureRecognizer, context: Context) { pan.isEnabled = isEnabled }
  func handleUIGestureRecognizerAction(_ pan: UIPanGestureRecognizer, context: Context) {
    let at = context.converter.localLocation, now = at.x
    moved(Drag(from: now - pan.translation(in: pan.view).x, now: now, height: at.y, isOver: ![.began, .changed].contains(pan.state)))
  }

  final class Judge: NSObject, UIGestureRecognizerDelegate {
    func gestureRecognizerShouldBegin(_ recognizer: UIGestureRecognizer) -> Bool {
      guard let pan = recognizer as? UIPanGestureRecognizer else { return false }
      let speed = pan.velocity(in: pan.view)
      return abs(speed.x) > abs(speed.y)
    }
  }
}
