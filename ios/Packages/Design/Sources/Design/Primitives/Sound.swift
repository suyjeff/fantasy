import AVFoundation

/// The reveal's two sounds, recorded from the web app's (cuelume's "count" and "ready", in the material it plays them in).
/// The silent switch turns them off, and what is already playing goes on.
@MainActor public final class RevealSound {
  public enum Cue: String, CaseIterable {
    /// The ranking starts to roll in.
    case count
    /// Everyone is in.
    case ready
  }
  private var players: [Cue: AVAudioPlayer] = [:]

  public init() {}

  /// Reads them, so that the first isn't late.
  public func prepare() {
    guard players.isEmpty else { return }
    try? AVAudioSession.sharedInstance().setCategory(.ambient)
    for cue in Cue.allCases {
      guard let url = Bundle.module.url(forResource: cue.rawValue, withExtension: "m4a"), let player = try? AVAudioPlayer(contentsOf: url) else { continue }
      player.prepareToPlay()
      players[cue] = player
    }
  }

  /// One at a time: the next cuts off the last.
  public func play(_ cue: Cue) {
    for player in players.values where player.isPlaying { player.stop() }
    players[cue]?.currentTime = 0
    players[cue]?.play()
  }
}
