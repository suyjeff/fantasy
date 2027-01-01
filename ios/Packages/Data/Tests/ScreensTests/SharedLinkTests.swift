import Foundation
import Golden
import Slices
import Testing
@testable import Screens

@Suite struct SharedLinks {
  private func link(_ text: String) throws -> SharedLink? { SharedLink(try #require(URL(string: text))) }

  @Test("A week's ranking") func reveal() throws {
    let nine = try #require(try link("https://ff.sujeff.com/?league=123&season=2026&reveal=9#power"))
    #expect(nine.league == "123" && nine.season == "2026" && nine.what == .reveal(week: 9))
    #expect(try link("https://ff.sujeff.com/?league=espn%3A44&reveal=01#power")?.what == .reveal(week: 1))
    #expect(try link("https://ff.sujeff.com/?league=espn%3A44&reveal=01#power")?.league == "espn:44")
    for latest in ["reveal=1", "reveal", "reveal=0", "reveal=soon"] { #expect(try link("https://ff.sujeff.com/?\(latest)")?.what == .reveal(week: nil), "\(latest)") }
  }
  @Test("A trade, only with its league") func trade() throws {
    #expect(try link("https://ff.sujeff.com/?league=123&season=2026&trade=1.2.4034%2C2.1.%2420#trades")?.what == .trade("1.2.4034,2.1.$20"))
    #expect(try link("https://ff.sujeff.com/?trade=1.2.4034") == nil)
  }
  @Test("Its league can be any of those in the app") func ways() throws {
    let open = LoadArg(username: "someone", leagueId: "1"), other = LoadArg(username: "another", leagueId: "2"), espn = LoadArg(provider: .espn, leagueId: "44", teamId: "3")
    var settings = try JSONDecoder().decode(SettingsSlice.self, from: Golden.cases("wk13", "settings")[0].out.data())
    settings.leagueId = "1"
    var saved = SavedLeagues()
    for one in [other, espn, open] { saved.open(one) }
    func way(_ league: String, from asked: LoadArg) throws -> SharedLink.Way? { try link("https://ff.sujeff.com/?league=\(league)&reveal=9")?.way(from: asked, settings, saved: saved) }
    #expect(try way("1", from: open.over(.playoffs)) == .here)
    #expect(try way("2", from: open) == .open(other))
    #expect(try way("espn:44", from: open) == .open(espn))
    #expect(try way("44", from: open) == .nowhere && way("9", from: open) == .nowhere)
    // The open one by the number it had last season, which it no longer goes by.
    settings.leagueId = "7"
    #expect(try way("1", from: open.over(.playoffs)) == .nowhere)
    // From an earlier season of it, this one's.
    #expect(try way("1", from: LoadArg(username: "someone", leagueId: "7", season: "2025")) == .open(open))
  }
  @Test("An ESPN league has one number for every season, so the link's says which") func seasons() throws {
    let open = LoadArg(provider: .espn, leagueId: "44", teamId: "3")
    var then = open
    then.season = "2025"
    var settings = try JSONDecoder().decode(SettingsSlice.self, from: Golden.cases("wk13", "settings")[0].out.data())
    (settings.leagueId, settings.seasons) = ("espn:44", ["2026", "2025", "2024"])
    func way(_ season: String, in shown: String, from asked: LoadArg) throws -> SharedLink.Way? {
      settings.season = shown
      return try link("https://ff.sujeff.com/?league=espn:44&season=\(season)&reveal=9")?.way(from: asked, settings, saved: SavedLeagues())
    }
    #expect(try way("2026", in: "2026", from: open) == .here && way("2025", in: "2025", from: then) == .here)
    #expect(try way("2025", in: "2026", from: open) == .open(then) && way("2026", in: "2025", from: then) == .open(open))
    #expect(try way("2019", in: "2026", from: open) == .nowhere)
    // It was asked for, and another came: not for ever.
    #expect(try way("2025", in: "2024", from: then) == .nowhere)
  }
  @Test("Every other address is the browser's", arguments: ["https://ff.sujeff.com/", "https://ff.sujeff.com/#trades", "https://ff.sujeff.com/?league=123", "https://example.com/?reveal=9", "http://ff.sujeff.com/?reveal=9", "https://ff.sujeff.com/data/x?reveal=9"])
  func others(_ address: String) throws { #expect(try link(address) == nil) }
}
