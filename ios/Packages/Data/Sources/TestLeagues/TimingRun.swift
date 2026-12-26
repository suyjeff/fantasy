#if canImport(JavaScriptCore)
import Engine
import Foundation
import Golden
import Observation
import Screens
import Slices

/// Runs each job on the week 1 and superflex leagues, a new engine every time, as a launch would (plans/ios/PLAN.md, 2.4).
/// A live update is timed on the week 13 league, the only one with a recorded Sunday.
@MainActor @Observable
public final class TimingRun {
  public private(set) var report: TimingReport
  /// What it is on: "Superflex, 4 of 20".
  public private(set) var doing: String?
  public private(set) var trouble: String?
  /// The last run's report, once there is one.
  public private(set) var file: URL?

  public init(build: String) { report = TimingReport(phone: Self.phone, build: build) }

  /// Cancelled, it ends after the job it is on.
  public func run(times: Int = 20) async {
    guard doing == nil else { return }
    (doing, trouble, file) = ("Reading the recordings", nil, nil)
    report.timings = []
    await Self.readRecordings()
    let memory = Memory()
    report.memory = (memory.before, memory.before)
    let watch = Task.detached { await memory.watch() }
    do {
      for (name, title) in [("preseason", "Week 1"), ("superflex9", "Superflex")] {
        for i in 0..<times {
          doing = "\(title), \(i + 1) of \(times)"
          try await open(name, title)
          report.memory.peak = memory.peak
        }
      }
      doing = "Live updates"
      try await live(times)
      report.memory.peak = memory.peak
      let url = URL.temporaryDirectory.appending(path: "ceeemcee-timings.txt")
      try Data(report.text.utf8).write(to: url)
      file = url
    } catch is CancellationError {
      // Its screen closed.
    } catch {
      trouble = error.localizedDescription
    }
    watch.cancel()
    doing = nil
  }

  private func open(_ name: String, _ title: String) async throws {
    let engine = Recordings.engine(on: name)
    // An engine that is stopped answers all the same, so each job is followed by a look.
    _ = try await engine.load(Recordings.arg(name))
    try Task.checkCancellation()
    let build = try await time { try await engine.build() }
    add(title, "Build", nil, build)
    let season = try await time { for try await _ in engine.run(.season) {} }
    add(title, "Build and games' worth", 500, build + season)

    let start = ContinuousClock.now
    var first: Double?
    for try await step in engine.run(.trades) where first == nil && step.changed {
      if try await !engine.ask(.tradeIdeas, TradeIdeasArg(limit: 5)).cards.isEmpty { first = Self.since(start) }
    }
    if let first { add(title, "First trade ideas", 1000, first) }
    add(title, "Whole trade search", 3000, Self.since(start))
    add(title, "Games that move your odds", nil, try await time { for try await _ in engine.run(.levers(WhatIfArg())) {} })
    add(title, "Your paths", nil, try await time { for try await _ in engine.run(.paths(PathsArg())) {} })
  }

  private func live(_ times: Int) async throws {
    let frames = Recordings.day.frames
    let engine = Recordings.engine(on: "wk13", at: frames[0].at)
    let league = try await engine.load(Recordings.arg("wk13"))
    try await engine.build()
    for i in 0..<times {
      let frame = frames[i % frames.count]
      try Task.checkCancellation()
      try await Recordings.set(engine, to: frame.at)
      func sent(_ text: String) -> Data { Data(text.utf8) }
      let replies = LiveArg(
        league: league.leagueId, week: league.week, at: Timestamp(milliseconds: frame.at),
        board: sent(frame.board), schedule: sent(frame.schedule), stats: sent(frame.stats), matchups: sent(frame.matchups))
      let took = try await time {
        _ = try await engine.live(replies)
        _ = try await engine.ask(.week)
      }
      add("Week 13", "One live update", 50, took)
    }
  }

  private func add(_ league: String, _ job: String, _ budget: Double?, _ took: Double) {
    let new = Timing(league: league, job: job, budget: budget, runs: [took])
    if let i = report.timings.firstIndex(where: { $0.id == new.id }) { report.timings[i].runs.append(took) } else { report.timings.append(new) }
  }
  private func time(_ work: () async throws -> Void) async throws -> Double {
    let start = ContinuousClock.now
    try await work()
    try Task.checkCancellation()
    return Self.since(start)
  }
  private static func since(_ start: ContinuousClock.Instant) -> Double { (ContinuousClock.now - start) / .milliseconds(1) }

  /// Forty megabytes of JSON, off the main thread.
  @concurrent private nonisolated static func readRecordings() async { _ = (Recordings.all.bodies.count, Recordings.day.frames.count) }

  /// "iPhone17,1, iOS 27.2".
  private static var phone: String {
    var system = utsname()
    uname(&system)
    let machine = withUnsafeBytes(of: &system.machine) { String(decoding: $0.prefix { $0 != 0 }, as: UTF8.self) }
    let ios = ProcessInfo.processInfo.operatingSystemVersion
    return "\(machine), iOS \(ios.majorVersion).\(ios.minorVersion)"
  }
}

/// What the app takes up as iOS counts it, looked at fifty times a second.
private final class Memory: @unchecked Sendable {
  let before = Memory.now()
  private let lock = NSLock()
  private var most = 0.0

  var peak: Double { lock.withLock { max(most, before) } }

  func watch() async {
    while !Task.isCancelled {
      let now = Memory.now()
      lock.withLock { most = max(most, now) }
      try? await Task.sleep(for: .milliseconds(20))
    }
  }

  /// Megabytes, or 0 if iOS won't say.
  private static func now() -> Double {
    var info = task_vm_info_data_t()
    var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<natural_t>.size)
    let status = withUnsafeMutablePointer(to: &info) {
      $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
        task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count)
      }
    }
    return status == KERN_SUCCESS ? Double(info.phys_footprint) / 1_048_576 : 0
  }
}
#endif
