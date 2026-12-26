import Foundation

/// One job's times on one league, against its budget (plans/ios/PLAN.md, task 2.4).
public struct Timing: Identifiable, Equatable, Sendable {
  public var league: String
  public var job: String
  /// Milliseconds the 95th percentile may take; nil for one that is only worth knowing.
  public var budget: Double?
  public var runs: [Double]

  public var id: String { "\(league) \(job)" }

  public init(league: String, job: String, budget: Double?, runs: [Double] = []) {
    (self.league, self.job, self.budget, self.runs) = (league, job, budget, runs)
  }

  public var median: Double? {
    let sorted = runs.sorted()
    guard !sorted.isEmpty else { return nil }
    let half = sorted.count / 2
    return sorted.count % 2 == 1 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2
  }
  /// The least that 95 of every 100 runs came in under: of twenty, the nineteenth.
  public var p95: Double? {
    let sorted = runs.sorted()
    return sorted.isEmpty ? nil : sorted[Int((Double(sorted.count) * 0.95).rounded(.up)) - 1]
  }
  public var passes: Bool? { budget.flatMap { budget in p95.map { $0 < budget } } }

  public static func shown(_ milliseconds: Double?) -> String { milliseconds.map { String(format: $0 < 100 ? "%.1f" : "%.0f", $0) } ?? "–" }
}

/// Everything one press of Run found, as the file it is shared as.
public struct TimingReport: Equatable, Sendable {
  public var phone: String
  /// "Timings", or a build whose times say nothing.
  public var build: String
  public var timings: [Timing] = []
  /// Megabytes: before the first run, with the recordings read, and the most at any time after.
  public var memory: (before: Double, peak: Double) = (0, 0)
  public static let memoryBudget = 300.0

  public init(phone: String, build: String) { (self.phone, self.build) = (phone, build) }

  public var memoryPasses: Bool { memory.peak < Self.memoryBudget }

  public var text: String {
    var lines = ["CeeEmCee timings", phone, "\(build) build", "", "league\tjob\tmedian ms\tp95 ms\tbudget ms\tresult\truns ms"]
    for t in timings {
      let result = t.passes.map { $0 ? "under" : "over" } ?? ""
      let runs = t.runs.map { Timing.shown($0) }.joined(separator: " ")
      lines.append([t.league, t.job, Timing.shown(t.median), Timing.shown(t.p95), t.budget.map { Timing.shown($0) } ?? "", result, runs].joined(separator: "\t"))
    }
    lines += ["", "memory MB\tbefore \(Timing.shown(memory.before))\tpeak \(Timing.shown(memory.peak))\tbudget 300\t\(memoryPasses ? "under" : "over")", ""]
    return lines.joined(separator: "\n")
  }

  public static func == (a: Self, b: Self) -> Bool { a.text == b.text }
}
