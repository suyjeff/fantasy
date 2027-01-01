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
    #expect(rows.map(TradeWords.needs).contains("Needs RB 5.2, WR 4.5"))
    #expect(rows.compactMap(TradeWords.offers).contains { $0.hasPrefix("Offer them Bowers") })
  }
  @Test("The builder's bar is said in words") func verdict() throws {
    let deals = try read("wk13", "deal", DealSlice.self)
    #expect(TradeWords.verdict(deals[0]) == ["+2.0 points a week for you", "Better for you", "Likely"])
    #expect(TradeWords.verdict(deals[2]) == ["Choose a team to trade with"])
  }
  @Test("What a trade comes to, and what it does for each side") func outcome() throws {
    var deal = try read("wk13", "deal", DealSlice.self)[0]
    #expect(TradeWords.outcome(deal) == "Better for you in 3 of 5 weeks")
    #expect(TradeWords.changes(deal).map(\.title) == ["Pts/wk", "Playoff odds", "Title odds", "Expert value"])
    // Whoever gains more is ahead, and nobody where nobody gains.
    for row in TradeWords.changes(deal) { #expect(row.best.map { row.figures[$0].hasPrefix("+") } ?? true) }
    #expect(TradeWords.changes(deal)[0].best != nil)
    deal.word = "Worse for you"
    deal.leverage = nil
    #expect(TradeWords.outcome(deal) == "Worse for you" && TradeWords.changes(deal).count == 2)
  }
  @Test("A trade to send says who gets whom") func message() throws {
    let lines = TradeWords.message(try read("wk13", "shareTrade", ShareTradeSlice.self)[0], note: " You need \n a back ").split(separator: "\n").map(String.init)
    #expect(lines[1] == "“You need a back”" && lines.contains("Dense Tables gets Joe Burrow") && lines.contains("Playoff odds +1.6%"))
    #expect(TradeWords.note("  ") == nil)
  }
  @Test("What a trade adds is the banner's figure, whatever else is said of it") func compared() throws {
    var slice = try #require(try Golden.cases("wk13", "compare").first.map { try JSONDecoder().decode(CompareSlice.self, from: $0.out.data()) })
    // As the engine says it: the points aren't in the sentence too.
    let real = CompareWords.verdict(slice)
    #expect(real.perWeek == "+2.0" && !real.text.contains("2.0") && !real.text.hasSuffix("."))
    for (said, text) in [
      ("Trade A adds the most.", "Trade A adds the most"),
      ("Trade A adds the most. Trade B is the most likely to be accepted.", "Trade A adds the most. Trade B is the most likely to be accepted."),
    ] {
      slice.verdict = said
      #expect(CompareWords.verdict(slice) == (text, "+2.0"))
    }
    (slice.verdict, slice.gain) = ("Trade B is the most likely to be accepted.", nil)
    #expect(CompareWords.verdict(slice) == ("Trade B is the most likely to be accepted", nil))
  }
  @Test("Trades side by side say which leads, and only what any of them has", arguments: try! Golden.leagues()) func compare(_ league: String) throws {
    for slice in try read(league, "compare", CompareSlice.self) {
      let rows = CompareWords.rows(slice)
      #expect(rows.allSatisfy { $0.figures.count == slice.columns.count && $0.figures.contains { $0 != "–" } })
    }
    let slice = try read("wk13", "compare", CompareSlice.self)[0]
    let row = try #require(CompareWords.rows(slice).first)
    #expect(row.title == "Pts/wk" && row.figures == slice.columns.map(\.lineup.text))
  }
  @Test("The same trade put together another way is the same trade") func same() throws {
    let settings = try read("wk13", "settings", SettingsSlice.self)[0]
    let one = DealArg(teams: ["4", "12"], moves: [.init("a", from: "12", to: "4"), .init("b", from: "4", to: "12")])
    let other = DealArg(teams: ["12", "4"], moves: one.moves.reversed())
    #expect(Draft(one, in: settings).isSame(as: Draft(other, in: settings)))
    #expect(!Draft(one, in: settings).isSame(as: Draft(DealArg(teams: ["4", "12"], moves: [one.moves[0]]), in: settings)))
    let defaults = try #require(UserDefaults(suiteName: "compared"))
    defer { defaults.removePersistentDomain(forName: "compared") }
    #expect(Remembered(defaults).compared.isEmpty)
    Remembered(defaults).compared = [Draft(one, in: settings)]
    #expect(Remembered(defaults).compared == [Draft(one, in: settings)])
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
