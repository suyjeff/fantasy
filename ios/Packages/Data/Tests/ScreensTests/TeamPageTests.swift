import Foundation
import Golden
import Slices
import Testing
@testable import Screens

@Suite struct TeamPages {
  private func read<Slice: Decodable>(_ league: String, _ screen: String, _: Slice.Type = Slice.self) throws -> [Slice] {
    try Golden.cases(league, screen).map { try JSONDecoder().decode(Slice.self, from: $0.out.data()) }
  }

  @Test("A slot weighs him against your bench, the change it needs first", arguments: try! Golden.leagues()) func weigh(_ league: String) throws {
    for row in try read(league, "lineup", LineupSlice.self)[0].rows {
      guard case .startSit(let ids)? = TeamWords.weigh(row) else {
        #expect(row.against.isEmpty)
        continue
      }
      #expect((2...4).contains(ids.count) && Set(ids).count == ids.count)
      if let him = row.player { #expect(ids.first == him.id) }
      if let swap = row.swap { #expect(row.against.first?.id == swap.player.id) }
    }
  }
  @Test("How a team did in the playoffs is said in full, and as good or bad only once it is over") func status() {
    #expect(["Out, semis", "Out, final", "Missed", "Semis", "Final", "Champion"].map(LeagueWords.status) == ["Out in semifinals", "Out in the final", "Missed playoffs", "Semifinals", "Title game", "Champion"])
    #expect(["Clinched", "Champion", "Eliminated", "Out, semis", "Semis"].map(LeagueWords.isGood) == [true, true, false, false, nil])
  }
  @Test("A streamer's reason leaves out how easy his matchup is, which the line over it says") func streamer() throws {
    let lines = try Golden.leagues().flatMap { try read($0, "streamers", StreamersSlice.self) }.flatMap(\.rows).flatMap(\.reasons)
    #expect(lines.contains { $0.text.hasPrefix("Easy matchup: ") })
    #expect(lines.allSatisfy { !TeamWords.reason($0).contains("matchup: ") && $0.text.hasSuffix(TeamWords.reason($0).split(separator: ": ").last!) })
  }
  @Test("How sure a pick is said to be is as far as its odds are apart") func verdict() throws {
    let several = try read("wk13", "startSit", StartSitSlice.self).first { $0.options.count == 3 }
    var slice = try #require(several)
    #expect(slice.options.map(\.top.text) == ["62%", "23%", "15%"] && TeamWords.verdict(slice) == .clear)
    slice.options[1].top.n = 0.45
    #expect(TeamWords.verdict(slice) == .close)
    slice.pick = nil
    #expect(TeamWords.verdict(slice) == .none)
  }
  @Test("Start or sit answers in the order it was asked, which is how its tray knows itself", arguments: try! Golden.leagues()) func order(_ league: String) throws {
    for asked in try Golden.cases(league, "startSit") {
      let slice = try JSONDecoder().decode(StartSitSlice.self, from: asked.out.data())
      guard slice.mode == .players, slice.problem == nil else { continue }
      let arg = try JSONDecoder().decode(StartSitArg.self, from: asked.arg.data())
      #expect(slice.options.compactMap(\.players.first?.id) == arg.players)
      #expect(slice.pick == nil || slice.options.contains { $0.key == slice.pick })
    }
  }
  @Test("The change over the list, and what the other rows say of theirs") func change() throws {
    func lineup(_ league: String) throws -> LineupSlice { try read(league, "lineup")[0] }
    let empty = try #require(TeamWords.change(try lineup("superflex9")))
    #expect(empty.text == "Start Xavier Worthy at Superflex" && empty.gain == "+9.8" && empty.opens != nil)
    let two = try lineup("playoffs15")
    #expect(TeamWords.change(two)?.text == "Start Brock Bowers over Kyle Pitts Sr.")
    #expect(two.rows.compactMap { TeamWords.note($0, two) } == ["Start Diggs, +0.7 pts", "Only 0.5 pts over Diggs"])
    #expect(TeamWords.change(try lineup("wk13")) == nil)
    #expect(TeamWords.change(try lineup("results13")) == nil)
    // Nothing to change, and a start that is nearly even.
    var close = try lineup("wk5")
    for i in close.rows.indices { close.rows[i].swap = nil }
    #expect(TeamWords.change(close)?.text == "Close call: Deebo Samuel Sr. over Courtland Sutton")
    #expect(TeamWords.change(close)?.gain == "+0.1")
    #expect(close.rows.allSatisfy { TeamWords.note($0, close) == nil })
  }
  @Test("A place is named only where it isn't his position") func place() throws {
    let rows = try read("wk5", "lineup", LineupSlice.self)[0].rows
    let said = rows.compactMap { row in row.player.map { TeamWords.place($0, in: row.slot, game: row.game) } }
    #expect(said.first == "QB vs NYG" && said.contains("Flex, TE vs CLE"))
    #expect(TeamWords.place(try #require(rows[0].player), in: "SF", game: "BYE") == "Superflex, QB, bye")
  }
  @Test("Every add that gains something is on the page once, over what its group counts", arguments: try! Golden.leagues()) func groups(_ league: String) throws {
    let slice = try read(league, "waivers", WaiversSlice.self)[0]
    let groups = TeamWords.groups(slice.moves, week: nil)
    #expect(groups.flatMap(\.moves) == slice.moves.filter { $0.kind != .handcuff && ($0.gain.n ?? 0) >= 0.05 })
    #expect(groups.allSatisfy { group in group.moves.allSatisfy { $0.gainOf == group.moves[0].gainOf } })
  }
  @Test("A move says what to bid and who goes") func about() throws {
    let slice = try read("preseason", "waivers", WaiversSlice.self)[0]
    let add = try #require(slice.moves.first)
    #expect(TeamWords.about(add) == "WR, bid $46, drop \(try #require(add.drop).short)")
    #expect(TeamWords.groups(slice.moves, week: 1).map(\.counts) == ["pts/wk", "this week", "over a free agent"])
    #expect(TeamWords.groups(slice.moves, week: 2).map(\.counts)[1] == "in week 1")
    #expect(TeamWords.budget(try #require(try read("wk13", "waivers", WaiversSlice.self)[0].faab)) == "$157 FAAB left. Most in your league.")
    let free = try read("wk13", "freeAgents", FreeAgentsSlice.self)[0].rows
    #expect(free.allSatisfy { !TeamWords.about($0).lowercased().contains("free agent") })
  }
  @Test("A strength's line is its first sentence") func fact() throws {
    let facts = try read("asgm11", "roster", RosterSlice.self)[0].strengths
    #expect(facts.first { $0.key == "efficiency" }.map(TeamWords.about) == "Loses 0.8 pts/wk to lineup choices")
    #expect(TeamWords.about(facts[0]) == "Hubbard, McCaffrey")
  }
  @Test("A claim has the figures its move has on the list", arguments: try! Golden.leagues()) func claim(_ league: String) throws {
    let moves = try read(league, "waivers", WaiversSlice.self)[0].moves
    for slice in try read(league, "waiver", WaiverSlice.self) {
      let claim = WaiverWords(slice)
      if let move = moves.first(where: { $0.player.id == slice.player.id }) {
        #expect(claim.gain == move.gain.text && claim.bid == move.bid)
      } else if slice.gain.isNone {
        #expect(claim.gain == nil && claim.drop == nil && claim.place != nil)
      }
      #expect(!claim.others.contains(claim.drop?.short ?? "nobody"))
    }
  }
  @Test("Changes and pickups on Week open what decides them") func moves() throws {
    let moves = try read("preseason", "week", WeekSlice.self)[0].moves
    let add = try #require(moves.first { $0.kind == .add }), cover = try #require(moves.first { $0.in != nil && $0.kind == .cover })
    #expect(WeekWords.route(add) == .waiver(try #require(add.in).id))
    #expect(WeekWords.route(cover) == .startSit([try #require(cover.out).id, try #require(cover.in).id]))
  }
}
