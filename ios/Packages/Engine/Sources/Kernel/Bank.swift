/// A run's seasons, drawn once and played as often as asked: for other results, records, expectations and luck. Dropping
/// the last reference frees them. Not Sendable, because playing draws the playoff weeks as brackets first need them: keep
/// it on one actor.
public final class Bank {
  let run: Run
  let draws: Draws

  /// Most of what it can hold, in numbers: 64 MB, where a real league takes 7.
  static let most = 1 << 23

  public init(_ run: Run) throws(KernelError) {
    guard run.sims * (run.n + run.games.count * 2 + run.weeks * run.n) <= Self.most else { throw .tooBig }
    self.run = run
    draws = Draws(run, held: run.sims)
    for k in 0..<run.sims { draws.fill(k) }
  }

  /// kernelHost.ts `play`: everyone's counts, and one team's own path when `me` is its index (−1: nobody's).
  public func play(_ run: Run, me: Int = -1) throws(KernelError) -> [Int32] {
    try check(run, me)
    let season = Season(run, draws)
    let tally = Tally(run, me: me)
    for k in 0..<self.run.sims { tally.count(season, k) }
    return tally.counts
  }

  /// kernelHost.ts `reach`: seasons each team was in each round, and won it.
  public func reach(_ run: Run) throws(KernelError) -> [Int32] {
    try check(run, -1)
    let season = Season(run, draws)
    let R = run.rounds.count
    var counts = [Int32](repeating: 0, count: run.n * R * 2)
    for k in 0..<self.run.sims {
      season.playRegular(k)
      season.rank()
      season.playBracket(k) { round, x, y, won in
        counts[(x * R + round) * 2] += 1
        if y >= 0 { counts[(y * R + round) * 2] += 1 }
        counts[(won * R + round) * 2 + 1] += 1
      }
    }
    return counts
  }

  /// kernelHost.ts `levers`: seasons `me` made the playoffs with each open game won by one side and by the other. In each
  /// season the side that won needs nothing, so only the other is played.
  public func levers(_ run: Run, me: Int, sims: Int) throws(KernelError) -> [Int32] {
    try check(run, me)
    guard sims >= 0 else { throw .malformed("a negative count") }
    let season = Season(run, draws)
    // A flipped score can change a week's median results, so a median league plays the season again.
    let again = run.median ? Season(run, draws) : nil
    var counts = [Int32](repeating: 0, count: run.games.count * 2)
    for k in 0..<min(sims, self.run.sims) {
      season.playRegular(k)
      let asDrawn: Int32 = season.isIn(me) ? 1 : 0
      for g in run.games.indices where run.games[g].result < 0 {
        let aWon = season.aWon(g)
        let flipped: Bool
        if let again {
          again.playRegular(k, flip: g, to: aWon ? 0 : 1)
          flipped = again.isIn(me)
        } else {
          flipped = season.isIn(me, flipping: g)
        }
        let other: Int32 = flipped ? 1 : 0
        counts[g * 2] += aWon ? asDrawn : other
        counts[g * 2 + 1] += aWon ? other : asDrawn
      }
    }
    return counts
  }

  private func check(_ run: Run, _ me: Int) throws(KernelError) {
    guard run.draws(like: self.run) else { throw .notThisBank }
    guard (-1..<run.n).contains(me) else { throw .noSuchTeam }
  }
}

extension Run {
  /// kernelHost.ts `sim`: a run played once, for everyone's counts. Few seasons are held at a time, so they stay in the
  /// processor's cache.
  public func sim() -> [Int32] {
    let draws = Draws(self, held: min(64, sims))
    let season = Season(self, draws)
    let tally = Tally(self, me: -1)
    for start in stride(from: 0, to: sims, by: 64) {
      let stretch = start..<min(sims, start + 64)
      for k in stretch { draws.fill(k) }
      for k in stretch { tally.count(season, k) }
    }
    return tally.counts
  }
}

/// Standard normals by season: each team's level, both sides of each game, and each playoff week.
final class Draws {
  let run: Run
  let held: Int
  let n: Int
  let weeks: Int
  let roundAt: [Int]
  let level: Cells<Double>
  let game: Cells<Double>
  /// NaN until a bracket needs it: half the league never plays a playoff week.
  let playoff: Cells<Double>

  init(_ run: Run, held: Int) {
    self.run = run
    self.held = held
    n = run.n
    weeks = run.weeks
    var at = 0
    roundAt = run.rounds.map { round in
      defer { at += round.count }
      return at
    }
    level = Cells(0, count: held * n)
    game = Cells(0, count: held * run.games.count * 2)
    playoff = Cells(.nan, count: held * weeks * n)
  }

  func seasonHash(_ k: Int) -> UInt32 { Draw.season(run.seed, run.from &+ Int32(k)) }

  /// Season k, over whichever one had its place.
  func fill(_ k: Int) {
    let h = k % held
    let season = seasonHash(k)
    let all = Draw.week(season, Draw.levelSlot)
    for i in 0..<n { level[h * n + i] = Draw.normal(all, run.teams[i]) }
    var at = h * run.games.count * 2
    for g in run.games {
      let week = Draw.week(season, g.week)
      game[at] = Draw.normal(week, run.teams[g.a])
      game[at + 1] = Draw.normal(week, run.teams[g.b])
      at += 2
    }
    for i in h * weeks * n..<(h + 1) * weeks * n { playoff[i] = .nan }
  }

  /// Team i in week j of a round of season k.
  func playoff(_ k: Int, round: Int, week j: Int, team i: Int) -> Double {
    let at = ((k % held) * weeks + roundAt[round] + j) * n + i
    let known = playoff[at]
    if !known.isNaN { return known }
    let x = Draw.normal(Draw.week(seasonHash(k), run.rounds[round][j]), run.teams[i])
    playoff[at] = x
    return x
  }
}
