import Foundation
import Golden
import Slices
import Testing
@testable import Screens

@Suite struct TradePages {
  private func read<Slice: Decodable>(_ league: String, _ screen: String, _: Slice.Type = Slice.self) throws -> [Slice] {
    try Golden.cases(league, screen).map { try JSONDecoder().decode(Slice.self, from: $0.out.data()) }
  }

  @Test("A card's key is its trade, there and back", arguments: try! Golden.leagues()) func keys(_ league: String) throws {
    for card in try read(league, "tradeIdeas", TradeIdeasSlice.self).flatMap(\.cards).flatMap(\.versions) {
      let trade = try #require(TradeArg(key: card.key))
      #expect(trade.key == card.key && trade.partner == card.partner.id)
      #expect(Set(trade.give) == Set(card.give.map(\.player.id)) && Set(trade.get) == Set(card.get.map(\.player.id)))
      let me = try #require(card.give.first).from
      #expect(TradeArg(trade.deal(from: me), from: me) == trade)
    }
  }
  @Test("A deal with money or a third team in it isn't one of these") func deals() {
    let trade = TradeArg(partner: "2", give: ["a"], get: ["b"])
    var deal = trade.deal(from: "1")
    deal.faab = [.init(from: "1", to: "2", dollars: 5)]
    #expect(TradeArg(deal, from: "1") == nil)
    deal.faab = []
    deal.teams.append("3")
    #expect(TradeArg(deal, from: "1") == nil)
  }
  @Test("Targets by position are all of them, once") func targets() throws {
    let slice = try read("wk13", "targets", TargetsSlice.self)[0]
    let by = TradeWords.positions(slice).dropFirst().flatMap { TradeWords.targets(slice.rows, at: $0) }
    #expect(Set(by.map(\.player.id)) == Set(slice.rows.map(\.player.id)) && by.count == slice.rows.count)
    #expect(TradeWords.targets(slice.rows, at: "ALL") == slice.rows)
  }
  @Test("What a team needs, and could spare") func needs() throws {
    let rows = try read("wk13", "targets", TargetsSlice.self)[0].needs
    #expect(rows.map(TradeWords.needs).contains("Needs RB +5.2, WR +4.5"))
    #expect(rows.compactMap(TradeWords.offers).contains { $0.hasSuffix("ould send Bowers") })
  }
  @Test("The builder's bar and the accessory are said in words") func verdict() throws {
    let deals = try read("wk13", "deal", DealSlice.self)
    #expect(TradeWords.verdict(deals[0]) == ["+2.0 points a week for you", "Better for you", "Likely"])
    #expect(TradeWords.verdict(deals[2]) == ["Pick a team to trade with"])
    #expect(TradeWords.spoken(summary: deals[0].summary) == "You and Tight Leading, 3 for 1, plus 2.0 a week")
  }
  @Test("A draft is its league's alone, and is there after the app is closed") func draft() throws {
    var settings = try read("wk13", "settings", SettingsSlice.self)[0]
    let draft = Draft(DealArg(teams: ["4", "12"], moves: [.init("6770", from: "12", to: "4")]), in: settings)
    let defaults = try #require(UserDefaults(suiteName: "drafts"))
    defer { defaults.removePersistentDomain(forName: "drafts") }
    Remembered(defaults).draft = draft
    #expect(Remembered(defaults).draft == draft && draft.belongs(to: settings))
    settings.leagueId = "another"
    #expect(!draft.belongs(to: settings))
    Remembered(defaults).draft = nil
    #expect(Remembered(defaults).draft == nil)
  }
}
