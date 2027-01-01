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
    if let last = Touch.last, now - last.at < wait, last.weight >= weight { return }
    Touch.last = (now, weight)
    touch()
    if Self.isHeard { Task(priority: .high) { await Player.shared.play(self) } }
  }

  /// Reads the sounds and wakes what is felt, so that the first isn't late.
  @MainActor public static func prepare() {
    Touch.tick.prepare()
    Touch.medium.prepare()
    if isHeard { Task(priority: .utility) { await Player.shared.prepare() } }
  }

  @MainActor private func touch() {
    switch self {
    case .tick:
      Touch.tick.selectionChanged()
      // They come in runs.
      Touch.tick.prepare()
    case .toggle, .open: Touch.light.impactOccurred()
    case .tap, .undo, .snap: Touch.medium.impactOccurred()
    case .discard: Touch.notice.notificationOccurred(.warning)
    case .success: Touch.notice.notificationOccurred(.success)
    case .error: Touch.notice.notificationOccurred(.error)
    // The reveal has beats of its own, and a sheet that goes was already under the finger.
    case .close, .count, .ready: break
    }
  }
}

/// What is felt. One of each for as long as the app runs: a new one has to wake the phone's motor first.
@MainActor private enum Touch {
  static var last: (at: ContinuousClock.Instant, weight: Int)?
  static let tick = UISelectionFeedbackGenerator()
  static let light = UIImpactFeedbackGenerator(style: .light)
  static let medium = UIImpactFeedbackGenerator(style: .medium)
  static let notice = UINotificationFeedbackGenerator()
}

/// What is heard, off the main thread: starting a sound can take several frames.
private actor Player {
  static let shared = Player()
  private var players: [Feel: AVAudioPlayer] = [:]

  func prepare() { for feel in Feel.allCases { _ = player(feel) } }

  private func player(_ feel: Feel) -> AVAudioPlayer? {
    if let player = players[feel] { return player }
    // With whatever else is playing, and under the silent switch.
    if players.isEmpty { try? AVAudioSession.sharedInstance().setCategory(.ambient) }
    // The app's own, or its widgets would carry them too.
    let url = Bundle.main.url(forResource: feel.rawValue, withExtension: "wav") ?? Bundle.main.url(forResource: feel.rawValue, withExtension: "m4a")
    guard let url, let player = try? AVAudioPlayer(contentsOf: url) else { return nil }
    player.prepareToPlay()
    players[feel] = player
    return player
  }

  /// One at a time: the next cuts off the last.
  func play(_ feel: Feel) {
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
