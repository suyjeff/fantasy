import Foundation
import Slices
import Testing
@testable import Screens

@Suite struct Launches {
  @Test("Launch arguments") func launch() {
    #expect(Launch(["app"]).league == nil)
    #expect(Launch(["app", "-user", "someone", "-league", "12"]).league == LoadArg(username: "someone", leagueId: "12"))
    #expect(Launch(["app", "-user", "-league", "12"]).league == nil)
    #expect(Launch(["app", "-timings", "-fixture", "wk5", "-state", "saved"]).fixture == "wk5")
    #expect(Launch(["app", "-timings"]).timings)
    #expect(Launch(["app", "-fixture", "wk5", "-draft"]).draft && !Launch(["app"]).draft)
  }
  @Test("The league picked is there next time, and gone when it's let go") func remembered() throws {
    let name = "remembered-\(UUID().uuidString)"
    let kept = Remembered(try #require(UserDefaults(suiteName: name)))
    defer { UserDefaults().removePersistentDomain(forName: name) }
    #expect(kept.league == nil)
    kept.league = LoadArg(username: "someone", leagueId: "12")
    #expect(kept.league == LoadArg(username: "someone", leagueId: "12"))
    let espn = LoadArg(provider: .espn, leagueId: "34", teamId: "5", season: "2025", horizon: .nextSix, playoffWeight: 1.5)
    kept.league = espn
    #expect(kept.league == espn)
    kept.league = nil
    #expect(kept.league == nil)
  }
  @Test("Of twenty runs the nineteenth is the 95th percentile") func timing() {
    let twenty = Timing(league: "Week 1", job: "Build", budget: 20, runs: (1...20).map(Double.init).reversed())
    #expect(twenty.median == 10.5)
    #expect(twenty.p95 == 19)
    #expect(twenty.passes == true)
    #expect(Timing(league: "", job: "", budget: 19, runs: twenty.runs).passes == false)
    #expect(Timing(league: "", job: "", budget: 19).passes == nil)
    #expect(Timing(league: "", job: "", budget: nil, runs: [3]).p95 == 3)
    var report = TimingReport(phone: "iPhone17,1", build: "Timings")
    (report.timings, report.memory) = ([twenty], (60, 280))
    #expect(report.text.contains("Week 1\tBuild\t10.5\t19.0\t20.0\tunder"))
    #expect(report.text.contains("peak 280"))
  }
}
