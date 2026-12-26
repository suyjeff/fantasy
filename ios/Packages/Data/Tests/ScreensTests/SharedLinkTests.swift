import Foundation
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
  @Test("Every other address is the browser's", arguments: ["https://ff.sujeff.com/", "https://ff.sujeff.com/#trades", "https://ff.sujeff.com/?league=123", "https://example.com/?reveal=9", "http://ff.sujeff.com/?reveal=9", "https://ff.sujeff.com/data/x?reveal=9"])
  func others(_ address: String) throws { #expect(try link(address) == nil) }
}
