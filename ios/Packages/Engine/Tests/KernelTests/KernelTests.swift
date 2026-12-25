import Foundation
import Kernel
import Testing

@Suite struct Parity {
  @Test("Every count is the TypeScript's", arguments: Fixture.leagues)
  func counts(_ league: String) throws {
    for set in try Fixture(league).sets {
      let bank = try set.bank()
      for (i, played) in set.runs.enumerated() {
        let run = try played.run()
        #expect(try bank.play(run, me: set.me) == played.play, "\(league) run \(i)")
        #expect(try bank.reach(run) == played.reach, "\(league) run \(i)")
        let everyone = played.play.prefix(Int(played.ints[3]) * (5 + Int(played.ints[3])))
        #expect(run.sim() == Array(everyone), "\(league) run \(i), played once")
        #expect(try bank.play(run) == Array(everyone), "\(league) run \(i), nobody followed")
      }
      for (sims, counts) in set.levers {
        #expect(try bank.levers(set.runs[0].run(), me: set.me, sims: sims) == counts, "\(league) levers over \(sims)")
      }
    }
  }

  @Test("All 76 runs are here") func all() throws {
    #expect(try Fixture.leagues.map { try Fixture($0).sets.reduce(0) { $0 + $1.runs.count } }.reduce(0, +) == 76)
  }
}

@Suite struct Refusals {
  let set: Fixture.Set
  /// A superflex league: median games and two-week rounds, twenty seasons of it.
  let ints: [Int32]
  let nums: [Double]

  init() throws {
    set = try Fixture("superflex9").sets[1]
    var ints = set.runs[0].ints
    ints[2] = 20
    self.ints = ints
    nums = set.runs[0].nums
  }

  /// Plays it every way there is; true if the kernel took it.
  func plays(_ ints: [Int32], _ nums: [Double]) -> Bool {
    guard let run = try? Run(ints: ints.span, nums: nums.span) else { return false }
    _ = run.sim()
    guard let bank = try? Bank(run) else { return false }
    for me in -1...1 {
      _ = try? bank.play(run, me: me)
      _ = try? bank.levers(run, me: me, sims: 5)
    }
    return (try? bank.reach(run)) != nil
  }

  @Test("Any number out of place is refused or played, never a crash") func garbage() {
    #expect(plays(ints, nums))
    for i in ints.indices {
      for value in [Int32.min, -1, 0, 1, 7, 64, 70_000, .max] where i != 2 || value < 70_000 {
        var bad = ints
        bad[i] = value
        _ = plays(bad, nums)
      }
    }
    for i in nums.indices {
      for value in [0, 1e308, -1e308, 5e-324] {
        var bad = nums
        bad[i] = value
        #expect(plays(ints, bad))
      }
      for value in [Double.nan, .infinity] {
        var bad = nums
        bad[i] = value
        #expect(!plays(ints, bad))
      }
    }
  }

  @Test("A run cut short or run on is refused") func lengths() {
    for count in 0..<ints.count { #expect(!plays(Array(ints.prefix(count)), nums)) }
    for count in 0..<nums.count { #expect(!plays(ints, Array(nums.prefix(count)))) }
    #expect(!plays(ints + [0], nums))
    #expect(!plays(ints, nums + [0]))
  }

  @Test("Too much is refused before it's allocated") func tooBig() {
    for (i, value) in [(2, 100_001), (3, 65), (6, 2049), (8, 65)] as [(Int, Int32)] {
      var bad = ints
      bad[i] = value
      #expect(throws: KernelError.tooBig) { try Run(ints: bad.span, nums: nums.span) }
    }
    var many = ints
    many[2] = 100_000
    #expect(throws: KernelError.tooBig) { try Bank(Run(ints: many.span, nums: nums.span)) }
  }

  @Test("A bank plays only its own league, and only teams in it") func otherLeague() throws {
    let run = try Run(ints: ints.span, nums: nums.span)
    let bank = try Bank(run)
    let other = try Fixture("wk5").sets[0].runs[0].run()
    #expect(throws: KernelError.notThisBank) { try bank.play(other) }
    #expect(throws: KernelError.notThisBank) { try bank.reach(other) }
    #expect(throws: KernelError.notThisBank) { try bank.levers(other, me: 0, sims: 5) }
    #expect(throws: KernelError.noSuchTeam) { try bank.play(run, me: 12) }
    #expect(throws: KernelError.noSuchTeam) { try bank.play(run, me: -2) }
    #expect(throws: KernelError.malformed("a negative count")) { try bank.levers(run, me: 0, sims: -1) }
    #expect(try bank.levers(run, me: 0, sims: 0).allSatisfy { $0 == 0 })
  }
}

@Suite(.enabled(if: ProcessInfo.processInfo.environment["KERNEL_TIMES"] != nil), .serialized)
struct Times {
  /// KERNEL_TIMES=1 swift test -c release --filter Times. Medians, for PLAN.md's "The same simulation, compiled".
  @Test func table() throws {
    func ms(_ work: () throws -> Void) rethrows -> String {
      let clock = ContinuousClock()
      let took = try (0..<15).map { _ in try clock.measure(work) / .milliseconds(1) }.sorted()[7]
      return String(format: "%6.1f", took)
    }
    print("league      odds in the build   draw   worth and round odds   levers")
    for league in Fixture.leagues {
      let set = try Fixture(league).sets[0]
      let runs = try set.runs.map { try $0.run() }
      let bank = try set.bank()
      let sim = ms { _ = runs[0].sim() }
      let draw = try ms { _ = try set.bank() }
      let worth = try ms {
        for run in runs { _ = try bank.play(run, me: set.me) }
        _ = try bank.reach(runs[0])
      }
      let levers = try ms { _ = try bank.levers(runs[0], me: set.me, sims: 4000) }
      print(league.padding(toLength: 12, withPad: " ", startingAt: 0), sim, "           ", draw, worth, "               ", levers)
    }
  }
}
