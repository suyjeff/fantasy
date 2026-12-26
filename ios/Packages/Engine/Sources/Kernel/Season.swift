/// One season at a time of a run, in arrays used again for the next (src/engine/seasonBank.ts playRegular, standingsOf and
/// playBracket).
final class Season {
  let run: Run
  let draws: Draws
  let n: Int
  let sd: Double
  /// Doubled.
  let wins: Cells<Int32>
  let points: Cells<Double>
  let level: Cells<Double>
  /// Both sides of each game.
  let scores: Cells<Double>
  /// Team indices, best first, once ranked.
  let standings: Cells<Int>
  private let spare: Cells<Int>
  private let alive: Cells<Int>
  private let weekTeam: Cells<Int>
  private let weekScore: Cells<Double>

  init(_ run: Run, _ draws: Draws) {
    self.run = run
    self.draws = draws
    n = run.n
    sd = root2 * run.sigma
    wins = Cells(0, count: n)
    points = Cells(0, count: n)
    level = Cells(0, count: n)
    scores = Cells(0, count: run.games.count * 2)
    standings = Cells(0, count: n)
    spare = Cells(0, count: n)
    alive = Cells(0, count: run.size)
    weekTeam = Cells(0, count: run.median ? run.games.count * 2 : 0)
    weekScore = Cells(0, count: run.median ? run.games.count * 2 : 0)
  }

  func aWon(_ g: Int) -> Bool { scores[g * 2] > scores[g * 2 + 1] }

  /// What a lock's margin is judged against: the game's expected margin at these levels.
  private func margin(_ g: Run.Game) -> Double { g.meanA + level[g.a] - g.meanB - level[g.b] }

  /// Season k's games; `flip` fixes one more, to `result`, for this season.
  func playRegular(_ k: Int, flip: Int = -1, to result: Int32 = 0) {
    let h = k % draws.held
    for i in 0..<n {
      wins[i] = run.wins[i]
      points[i] = run.points[i]
      level[i] = run.tau * draws.level[h * n + i]
    }
    let sigma = run.sigma
    let first = h * run.games.count * 2
    var inWeek = 0
    for gi in run.games.indices {
      let g = run.games[gi]
      var a = g.meanA + level[g.a] + sigma * draws.game[first + gi * 2]
      var b = g.meanB + level[g.b] + sigma * draws.game[first + gi * 2 + 1]
      let fixed = gi == flip ? result : g.result
      if fixed >= 0 { (a, b) = lockedScores(aWins: fixed == 1, a, b, mu: margin(g), sd: sd) }
      scores[gi * 2] = a
      scores[gi * 2 + 1] = b
      points[g.a] += a
      points[g.b] += b
      wins[a > b ? g.a : g.b] += 2
      guard run.median else { continue }
      place(g.a, a, after: inWeek)
      place(g.b, b, after: inWeek + 1)
      inWeek += 2
      if g.endsWeek {
        for j in 0..<inWeek / 2 { wins[weekTeam[j]] += 2 }
        inWeek = 0
      }
    }
  }

  /// Puts a score among the week's so far, highest first; level ones keep their order.
  private func place(_ team: Int, _ score: Double, after count: Int) {
    var j = count
    while j > 0 && weekScore[j - 1] < score {
      weekScore[j] = weekScore[j - 1]
      weekTeam[j] = weekTeam[j - 1]
      j -= 1
    }
    weekScore[j] = score
    weekTeam[j] = team
  }

  /// Orders `standings` by wins, then points, then index; with divisions, their winners first.
  func rank() {
    for i in 0..<n {
      let w = wins[i], p = points[i]
      var j = i - 1
      while j >= 0 {
        let o = standings[j]
        guard w > wins[o] || (w == wins[o] && p > points[o]) else { break }
        standings[j + 1] = o
        j -= 1
      }
      standings[j + 1] = i
    }
    guard run.divided else { return }
    var seen: UInt64 = 0
    var top = 0
    var rest = 0
    for q in 0..<n {
      let i = standings[q]
      let d = run.division[i]
      if d >= 0 && seen & (1 << UInt64(d)) == 0 {
        seen |= 1 << UInt64(d)
        standings[top] = i
        top += 1
      } else {
        spare[rest] = i
        rest += 1
      }
    }
    for q in 0..<rest { standings[top + q] = spare[q] }
  }

  /// Whether a team makes the playoffs on these wins and points (nobody, −1, always does).
  func isIn(_ me: Int) -> Bool {
    if run.size == 0 { return false }
    if me < 0 { return true }
    var ahead = 0
    if run.divided {
      rank()
      while standings[ahead] != me { ahead += 1 }
    } else {
      let w = wins[me], p = points[me]
      for j in 0..<n where j != me && (wins[j] > w || (wins[j] == w && (points[j] > p || (points[j] == p && j < me)))) { ahead += 1 }
    }
    return ahead < run.nPlayoff
  }

  /// The same with one game gone the other way: only its two teams' wins and points change, and they are put back.
  func isIn(_ me: Int, flipping gi: Int) -> Bool {
    let g = run.games[gi]
    let aWon = aWon(gi)
    let a = scores[gi * 2], b = scores[gi * 2 + 1]
    let (newA, newB) = lockedScores(aWins: !aWon, a, b, mu: margin(g), sd: sd)
    let was = (wins[g.a], wins[g.b], points[g.a], points[g.b])
    wins[g.a] = was.0 + (aWon ? -2 : 2)
    wins[g.b] = was.1 + (aWon ? 2 : -2)
    points[g.a] = was.2 - a + newA
    points[g.b] = was.3 - b + newB
    let result = isIn(me)
    (wins[g.a], wins[g.b], points[g.a], points[g.b]) = was
    return result
  }

  /// Season k's bracket from `standings`. Each game is told: the round, its sides (y −1: a bye) and who won.
  @inline(__always) func playBracket(_ k: Int, _ onGame: (_ round: Int, _ x: Int, _ y: Int, _ won: Int) -> Void) {
    var left = run.size
    for slot in 0..<left { alive[slot] = run.order[slot] <= run.nPlayoff ? standings[run.order[slot] - 1] : -1 }
    var round = 0
    while left > 1 {
      for m in stride(from: 0, to: left, by: 2) {
        let x = alive[m], y = alive[m + 1]
        var won = max(x, y)
        if x >= 0 && y >= 0 { won = score(k, round, x) >= score(k, round, y) ? x : y }
        if won >= 0 { onGame(round, x >= 0 ? x : y, x >= 0 ? y : -1, won) }
        alive[m / 2] = won
      }
      left /= 2
      round += 1
    }
  }

  private func score(_ k: Int, _ round: Int, _ i: Int) -> Double {
    var x = run.roundMeans[round * n + i]
    for j in run.rounds[round].indices { x += level[i] + run.sigma * draws.playoff(k, round: round, week: j, team: i) }
    return x
  }
}

/// `play`'s counts, laid out as kernelHost.ts has them.
final class Tally {
  private let run: Run
  private let me: Int
  /// `me`'s open games, and whether it is side a.
  private let open: [(game: Int, isA: Bool)]
  private let cells: Cells<Int32>
  private let row: Int
  private let recordAt: Int
  private let roundAt: Int
  private let seedAt: Int

  init(_ run: Run, me: Int) {
    self.run = run
    self.me = me
    open = me < 0 ? [] : run.games.enumerated().compactMap { i, g in g.result < 0 && (g.a == me || g.b == me) ? (i, g.a == me) : nil }
    row = 5 + run.n
    recordAt = run.n * row
    roundAt = recordAt + (open.count + 1) * 2
    seedAt = roundAt + run.rounds.count * (run.n + 2)
    cells = Cells(0, count: me < 0 ? recordAt : seedAt + run.n * (run.n + 1))
  }

  var counts: [Int32] { (0..<cells.count).map { cells[$0] } }

  /// Plays season k and counts it.
  func count(_ season: Season, _ k: Int) {
    season.playRegular(k)
    season.rank()
    let n = run.n
    var mySeed = 0
    for q in 0..<n {
      let i = season.standings[q]
      let at = i * row
      cells[at] += season.wins[i]
      if q < run.nPlayoff && run.size > 0 { cells[at + 1] += 1 }
      if q < run.byes { cells[at + 2] += 1 }
      cells[at + 5 + q] += 1
      if i == me { mySeed = q }
    }
    let last = run.rounds.count - 1
    season.playBracket(k) { round, x, y, won in
      if round == last {
        cells[x * row + 3] += 1
        if y >= 0 { cells[y * row + 3] += 1 }
        cells[won * row + 4] += 1
      }
      guard me >= 0 && (x == me || y == me) else { return }
      let whom = 1 + (x == me ? y : x)
      let at = roundAt + round * (n + 2)
      if won == me { cells[at] += 1 }
      cells[at + 1 + whom] += 1
      if round == 0 { cells[seedAt + mySeed * (n + 1) + whom] += 1 }
    }
    guard me >= 0 else { return }
    var won = 0
    for (game, isA) in open where season.aWon(game) == isA { won += 1 }
    cells[recordAt + won * 2] += 1
    if mySeed < run.nPlayoff && run.size > 0 { cells[recordAt + won * 2 + 1] += 1 }
  }
}
