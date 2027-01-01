import Engine
import Foundation
import Slices

/// What the live week needs of the engine.
public protocol LiveEngine: Sendable {
  func live(_ replies: LiveArg) async throws -> PollSlice
  func poll() async throws -> PollSlice
}

/// Reads the week's scores while its games are on. When to ask, and where, is the engine's to say (`PollSlice`,
/// src/engine/liveWeek.ts): this keeps the time, fetches, and hands over the replies as they came. It runs for as long as
/// the task that called `run` does, so stopping it is cancelling that: nothing goes out after.
@MainActor
public final class LiveWeek {
  public typealias Get = @Sendable (URL) async throws -> FetchReply

  /// The longest it sleeps before asking the engine again, whatever there is to wait for.
  static let longest = Duration.seconds(3600)
  /// How many rounds in a row can bring no scores before it is worth saying.
  static let patience = 3

  private let engine: any LiveEngine
  private let get: Get
  private let clock: any Clock<Duration>
  private let now: @Sendable () -> Date
  /// When the last round that brought scores went out: it stands for the next one when the app is back within `gap` of it.
  private var last: (league: LeagueID, week: Int, at: Date)?

  public init(engine: any LiveEngine, get: @escaping Get, clock: any Clock<Duration> = ContinuousClock(), now: @escaping @Sendable () -> Date = { Date() }) {
    self.engine = engine
    self.get = get
    self.clock = clock
    self.now = now
  }

  /// The engine has let go of the scores it had.
  func forget() { last = nil }

  /// One round at once, then one a minute while a game is on; between games it sleeps until the next kickoff window, or
  /// until the week settles. `landed` is called when screens are worth asking again, and told whether scores came with it; `stuck` when
  /// they haven't for a few rounds.
  public func run(landed: @MainActor (_ scores: Bool) async -> Void, stuck: @MainActor () -> Void = {}) async {
    var missed = 0
    func miss() {
      missed += 1
      if missed == Self.patience { stuck() }
    }
    // Due whatever `poll` says: on coming in, and at a time the engine asked to be woken at.
    var due = true
    while !Task.isCancelled {
      var wait = Self.longest
      do {
        var next = try await engine.poll()
        try Task.checkCancellation()
        if let from = next.from, next.poll || due {
          due = false
          // Milliseconds since this round began, or the last one that stands for it.
          var ago = since(from)
          if ago >= from.gap {
            let start = now()
            if let reply = try await round(from) {
              next = reply.next
              if reply.scores { missed = 0 } else if Self.hasScores(from) { miss() }
              await landed(reply.scores)
            } else {
              // Nothing came back: again in a minute, though no game is on.
              miss()
              due = true
            }
            ago = now().timeIntervalSince(start) * 1000
          }
          if next.poll || due { wait = .milliseconds(max(0, from.every - ago)) }
        }
        if !next.poll, let wake = next.wake {
          // Just past it, so the engine agrees that it has come.
          let left = Duration.milliseconds(max(0, wake.date.timeIntervalSince(now()) * 1000) + 500)
          if left <= wait { (wait, due) = (left, true) }
        }
      } catch {
        // Cancelled; or no league is open, or the engine refused a reply.
        if !Task.isCancelled {
          AppLog.problem("The scores weren't taken in", error)
          miss()
        }
        (wait, due) = (.seconds(60), true)
      }
      guard !Task.isCancelled, (try? await clock.sleep(for: wait)) != nil else { return }
    }
  }

  /// Milliseconds since this league's last round.
  private func since(_ from: LiveFrom) -> Double {
    guard let last, last.league == from.league, last.week == from.week else { return .infinity }
    return now().timeIntervalSince(last.at) * 1000
  }

  /// Whether there are scores to ask for at all.
  private static func hasScores(_ from: LiveFrom) -> Bool { from.stats != nil || from.matchups != nil }

  /// Nil when nothing came back. The board and the schedule alone bring no points.
  private func round(_ from: LiveFrom) async throws -> (next: PollSlice, scores: Bool)? {
    let began = now()
    async let board = Self.read(from.board, get)
    async let schedule = Self.read(from.schedule, get)
    async let stats = Self.read(from.stats, get)
    async let matchups = Self.read(from.matchups, get)
    let (a, b, c, d) = await (board, schedule, stats, matchups)
    try Task.checkCancellation()
    guard a != nil || b != nil || c != nil || d != nil else { return nil }
    // As of when they are all in: a game over by then settles on points no older.
    let next = try await engine.live(LiveArg(league: from.league, week: from.week, at: Timestamp(now()), board: a, schedule: b, stats: c, matchups: d))
    if next.unread { AppLog.problem("The scores that came couldn't be read", URLError(.cannotParseResponse)) }
    let scores = (c != nil || d != nil) && !next.unread
    // One that brought no scores doesn't stand for the next: whoever tries again has them asked for.
    if scores || !Self.hasScores(from) { last = (from.league, from.week, began) }
    return (next, scores)
  }

  /// The body, when it has the ends of a JSON object or array: a sign-in page brings no scores. The engine reads it, and
  /// says when it couldn't (`unread`).
  @concurrent private nonisolated static func read(_ url: URL?, _ get: Get) async -> Data? {
    guard let url else { return nil }
    do {
      let reply = try await get(url)
      let ink = { (byte: UInt8) in byte > 32 }
      guard reply.status == 200, let first = reply.body.first(where: ink), let last = reply.body.last(where: ink),
        [[UInt8(ascii: "{"), UInt8(ascii: "}")], [UInt8(ascii: "["), UInt8(ascii: "]")]].contains([first, last])
      else { throw URLError(.badServerResponse) }
      return reply.body
    } catch {
      AppLog.problem("A reply with scores was no use", error)
      return nil
    }
  }
}
