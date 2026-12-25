import SwiftUI

/// What a touch feels like (plans/ios/PLAN.md, section 12). `success` and `error` are the system's, by the same names.
/// Feedback answers a touch: data arriving is silent.
extension SensoryFeedback {
  /// Segments, chart weeks, the stops of your read.
  public static var tick: SensoryFeedback { .selection }
  /// A player in or out of a deal or a lineup.
  public static var toggle: SensoryFeedback { .impact(weight: .light) }
  /// Sending and saving.
  public static var tap: SensoryFeedback { .impact(weight: .medium) }
  /// Dragging a player between slots.
  public static var lift: SensoryFeedback { .impact(flexibility: .soft) }
  public static var drop: SensoryFeedback { .impact(flexibility: .rigid) }
  /// Something discarded, with undo.
  public static var warn: SensoryFeedback { .warning }
}
