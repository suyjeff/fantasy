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
  @Test("What was kept as it is now reads, and what doesn't is put aside before anything is written over it") func unread() throws {
    let name = "remembered-\(UUID().uuidString)"
    let defaults = try #require(UserDefaults(suiteName: name))
    let kept = Remembered(defaults)
    defer { UserDefaults().removePersistentDomain(forName: name) }
    // As the app writes them today: a change that can't read these loses what people have.
    let deal = #"{"teams":["1","2"],"moves":[{"player":"4034","from":"1","to":"2"}],"faab":[{"from":"2","to":"1","dollars":20}]}"#
    defaults.set(Data(#"{"provider":"sleeper","username":"someone","leagueId":"12"}"#.utf8), forKey: "opened")
    defaults.set(Data(#"{"all":[{"arg":{"provider":"espn","leagueId":"44","teamId":"3"},"name":"L"}],"openID":"espn:44"}"#.utf8), forKey: "leagues")
    defaults.set(Data(#"{"league":"12","team":"1","deal":\#(deal)}"#.utf8), forKey: "draft")
    defaults.set(Data(#"[{"league":"12","team":"1","deal":\#(deal)}]"#.utf8), forKey: "compared")
    #expect(kept.league == LoadArg(username: "someone", leagueId: "12"))
    #expect(kept.leagues.open?.name == "L")
    #expect(kept.draft?.deal.faab.first?.dollars == 20 && kept.compared.count == 1)

    let odd = Data(#"{"league":12}"#.utf8)
    defaults.set(odd, forKey: "draft")
    #expect(kept.draft == nil)
    kept.draft = nil
    #expect(defaults.data(forKey: "draft") == nil && defaults.data(forKey: "draft.unread") == odd)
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
