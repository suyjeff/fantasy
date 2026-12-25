/// Why the kernel wouldn't play something. It never traps on what it's given.
public enum KernelError: Error, Equatable {
  /// Not a run as src/engine/kernelHost.ts lays one out, and what was wrong.
  case malformed(String)
  /// More seasons, teams or games than any league has.
  case tooBig
  /// Played from a bank drawn for other teams, games or rounds.
  case notThisBank
  case noSuchTeam
}

/// One run of the season, read from the flat numbers src/engine/kernelHost.ts describes. Everything that indexes is checked
/// here, once, so playing it needs no checks.
public struct Run: Sendable {
  struct Game: Equatable {
    var week: Int32
    var a: Int
    var b: Int
    /// −1 open, 1 a wins, 0 b wins.
    var result: Int32
    var meanA: Double
    var meanB: Double
    /// The last of its week, when the week's median is settled.
    var endsWeek: Bool
  }

  let seed: UInt32
  let from: Int32
  let sims: Int
  let n: Int
  let nPlayoff: Int
  /// Bracket slots; 0 without playoffs.
  let size: Int
  let median: Bool
  let teams: [Int32]
  /// Doubled, so a tie is a whole number.
  let wins: [Int32]
  let points: [Double]
  let division: [Int]
  /// Two or more divisions, whose winners take the top seeds.
  let divided: Bool
  /// The seed in each bracket slot, from 1.
  let order: [Int]
  let rounds: [[Int32]]
  /// By round, then team.
  let roundMeans: [Double]
  let games: [Game]
  let sigma: Double
  let tau: Double

  var byes: Int { size > 0 ? size - nPlayoff : 0 }
  var weeks: Int { rounds.reduce(0) { $0 + $1.count } }

  /// Bits of a UInt64 hold teams and divisions. The limits together keep every count inside an Int32.
  static let maxTeams = 64
  static let maxGames = 2048
  static let maxWeeks = 64
  static let maxSims = 100_000
  static let maxWins: Int32 = 1000

  public init(ints: Span<Int32>, nums: Span<Double>) throws(KernelError) {
    func need(_ ok: Bool, _ what: String) throws(KernelError) {
      if !ok { throw .malformed(what) }
    }
    let head = 10
    try need(ints.count >= head, "header")
    let n = Int(ints[3]), size = Int(ints[5]), G = Int(ints[6]), R = Int(ints[7]), W = Int(ints[8])
    seed = UInt32(bitPattern: ints[0])
    from = ints[1]
    sims = Int(ints[2])
    self.n = n
    nPlayoff = Int(ints[4])
    self.size = size
    try need(sims >= 0 && n >= 0 && size >= 0 && G >= 0 && W >= 0, "a negative count")
    guard sims <= Self.maxSims, n <= Self.maxTeams, size <= Self.maxTeams, G <= Self.maxGames, W <= Self.maxWeeks else { throw .tooBig }
    if size == 0 {
      try need((0...1).contains(nPlayoff) && nPlayoff <= n && R == 0, "playoffs without a bracket")
    } else {
      try need(size > 1 && size.nonzeroBitCount == 1 && nPlayoff <= n && nPlayoff <= size && nPlayoff > size / 2, "bracket size")
      try need(R == size.trailingZeroBitCount, "rounds")
    }
    try need(ints[9] == 0 || ints[9] == 1, "median")
    median = ints[9] == 1
    try need(ints.count == head + 3 * n + size + R + W + 4 * G, "how many ints")
    try need(nums.count == 2 + n + R * n + 2 * G, "how many nums")
    for i in nums.indices { try need(nums[i].isFinite, "a number that isn't finite") }

    var at = head
    func ahead(_ count: Int) -> [Int32] {
      defer { at += count }
      return (at..<at + count).map { ints[$0] }
    }
    teams = ahead(n)
    wins = ahead(n)
    try need(wins.allSatisfy { (0...Self.maxWins).contains($0) }, "wins")
    division = ahead(n).map(Int.init)
    try need(division.allSatisfy { (-1..<n).contains($0) }, "division")
    divided = Set(division.filter { $0 >= 0 }).count > 1
    order = ahead(size).map(Int.init)
    try need(order.allSatisfy { (1...max(1, size)).contains($0) }, "bracket order")
    let lengths = ahead(R).map(Int.init)
    try need(lengths.allSatisfy { $0 > 0 && $0 <= W } && lengths.reduce(0, +) == W, "weeks in a round")
    rounds = lengths.map(ahead)

    var x = 2
    func numbers(_ count: Int) -> [Double] {
      defer { x += count }
      return (x..<x + count).map { nums[$0] }
    }
    sigma = nums[0]
    tau = nums[1]
    points = numbers(n)
    roundMeans = numbers(R * n)
    var games: [Game] = []
    games.reserveCapacity(G)
    for g in 0..<G {
      let i = at + g * 4
      let week = ints[i], a = Int(ints[i + 1]), b = Int(ints[i + 2]), result = ints[i + 3]
      try need((0..<n).contains(a) && (0..<n).contains(b) && a != b, "a game's teams")
      try need((-1...1).contains(result), "a game's result")
      try need(g == 0 || games[g - 1].week <= week, "games out of week order")
      let endsWeek = g == G - 1 || ints[i + 4] != week
      games.append(Game(week: week, a: a, b: b, result: result, meanA: nums[x + g * 2], meanB: nums[x + g * 2 + 1], endsWeek: endsWeek))
    }
    self.games = games
  }

  /// The same seasons: only results, record, expectations, sigma and tau may differ.
  func draws(like o: Run) -> Bool {
    teams == o.teams && size == o.size && rounds == o.rounds
      && games.count == o.games.count && zip(games, o.games).allSatisfy { $0.week == $1.week && $0.a == $1.a && $0.b == $1.b }
  }
}
