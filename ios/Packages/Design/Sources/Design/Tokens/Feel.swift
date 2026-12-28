import AVFoundation
import SwiftUI

/// What an action feels and sounds like, one name for both, so that they always land together. Feedback answers a touch: data
/// arriving is silent. The names and their sounds are the web app's (src/shared/lib/feedback.ts), recorded from cuelume in the
/// material it plays them in. The silent switch turns the sounds off, and so does Settings.
public enum Feel: String, CaseIterable, Sendable {
  /// A choice moves by one: a segment, a tab, a line of a menu, a week of a chart, a stop of a slider.
  case tick
  /// Something is put in or taken out: a player in a trade, a game's winner, a switch.
  case toggle
  /// A button that does something.
  case tap
  /// A sheet or a page comes up, and goes.
  case open, close
  /// Something is thrown away, and had back.
  case discard, undo
  /// What was asked for is done, or can't be.
  case success, error
  /// A page that was pulled down is back in its place.
  case snap
  /// The reveal's: the ranking starts to roll in, and everyone is in.
  case count, ready

  /// When two land on one touch, the heavier is the one that plays.
  var weight: Int {
    switch self {
    case .tick, .count: 1
    case .toggle, .snap: 2
    case .tap, .open, .close: 3
    case .ready: 4
    case .discard, .undo, .success, .error: 5
    }
  }
}

extension Feel {
  /// Whether sounds are on in Settings. What is felt is iOS's own setting.
  @MainActor public static var isHeard = true

  /// How soon after another it would be the same touch: a sheet comes up when the finger leaves a button that has already played.
  private var wait: Duration { self == .open || self == .close ? .milliseconds(500) : .milliseconds(90) }

  /// Plays it. A second one from the same touch is left out unless it is heavier.
  @MainActor public func play() {
    let now = ContinuousClock.now
    if let last = Player.last, now - last.at < wait, last.weight >= weight { return }
    Player.last = (now, weight)
    touch()
    if Self.isHeard { Player.play(self) }
  }

  /// Reads its sound, so that the first isn't late.
  @MainActor public static func prepare() { for feel in allCases { _ = Player.player(feel) } }

  @MainActor private func touch() {
    switch self {
    case .tick: UISelectionFeedbackGenerator().selectionChanged()
    case .toggle, .open: UIImpactFeedbackGenerator(style: .light).impactOccurred()
    case .tap, .undo, .snap: UIImpactFeedbackGenerator(style: .medium).impactOccurred()
    case .discard: UINotificationFeedbackGenerator().notificationOccurred(.warning)
    case .success: UINotificationFeedbackGenerator().notificationOccurred(.success)
    case .error: UINotificationFeedbackGenerator().notificationOccurred(.error)
    // The reveal has beats of its own, and a sheet that goes was already under the finger.
    case .close, .count, .ready: break
    }
  }
}

@MainActor private enum Player {
  static var last: (at: ContinuousClock.Instant, weight: Int)?
  private static var players: [Feel: AVAudioPlayer] = [:]

  static func player(_ feel: Feel) -> AVAudioPlayer? {
    if let player = players[feel] { return player }
    // With whatever else is playing, and under the silent switch.
    if players.isEmpty { try? AVAudioSession.sharedInstance().setCategory(.ambient) }
    let url = Bundle.module.url(forResource: feel.rawValue, withExtension: "wav") ?? Bundle.module.url(forResource: feel.rawValue, withExtension: "m4a")
    guard let url, let player = try? AVAudioPlayer(contentsOf: url) else { return nil }
    player.prepareToPlay()
    players[feel] = player
    return player
  }

  /// One at a time: the next cuts off the last.
  static func play(_ feel: Feel) {
    for player in players.values where player.isPlaying { player.stop() }
    guard let player = player(feel) else { return }
    player.currentTime = 0
    player.play()
  }
}

extension View {
  /// Plays it whenever `value` changes.
  public func feels<Value: Equatable>(_ feel: Feel, _ value: Value) -> some View { onChange(of: value) { feel.play() } }

  /// A button's: as the finger lands, not as it leaves.
  func feelsPress(_ isPressed: Bool) -> some View { onChange(of: isPressed) { _, now in if now { Feel.tap.play() } } }
}
