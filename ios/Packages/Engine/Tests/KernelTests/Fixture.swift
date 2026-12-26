import Foundation
import Kernel

/// The golden leagues' runs with the TypeScript's counts, written by `node plans/ios/spike/run.mjs build`, then `fixtures`,
/// which says how they're laid out.
struct Fixture {
  struct Played {
    let ints: [Int32]
    let nums: [Double]
    let play: [Int32]
    let reach: [Int32]

    func run() throws -> Run { try Run(ints: ints.span, nums: nums.span) }
  }
  /// Runs played from one bank, drawn from a run with none of their results.
  struct Set {
    let me: Int
    let runs: [Played]
    /// The first run's levers, by the cap on their seasons.
    let levers: [(sims: Int, counts: [Int32])]

    func bank() throws -> Bank { try Bank(runs[0].run()) }
  }
  static let leagues = ["asgm11", "wk13", "wk5", "playoffs15", "preseason", "superflex9"]

  let sets: [Set]

  init(_ league: String) throws {
    let url = Bundle.module.url(forResource: "Fixtures/\(league)", withExtension: "runs")!
    let bytes = try Data(contentsOf: url)
    var at = 0
    func next<T: BitwiseCopyable>(_: T.Type) -> T {
      defer { at += MemoryLayout<T>.size }
      return bytes.withUnsafeBytes { $0.loadUnaligned(fromByteOffset: at, as: T.self) }
    }
    func int() -> Int { Int(next(Int32.self)) }
    func list<T: BitwiseCopyable>(_ type: T.Type) -> [T] { (0..<int()).map { _ in next(type) } }
    sets = (0..<int()).map { _ in
      let me = int()
      let runs = (0..<int()).map { _ in Played(ints: list(Int32.self), nums: list(Double.self), play: list(Int32.self), reach: list(Int32.self)) }
      return Set(me: me, runs: runs, levers: (0..<int()).map { _ in (int(), list(Int32.self)) })
    }
    precondition(at == bytes.count)
  }
}
