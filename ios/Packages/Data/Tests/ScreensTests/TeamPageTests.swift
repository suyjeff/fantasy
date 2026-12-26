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
  @Test("Start or sit answers in the order it was asked, which is how its tray knows itself", arguments: try! Golden.leagues()) func order(_ league: String) throws {
    for asked in try Golden.cases(league, "startSit") {
      let slice = try JSONDecoder().decode(StartSitSlice.self, from: asked.out.data())
      guard slice.mode == .players, slice.problem == nil else { continue }
      let arg = try JSONDecoder().decode(StartSitArg.self, from: asked.arg.data())
      #expect(slice.options.compactMap(\.players.first?.id) == arg.players)
      #expect(slice.pick == nil || slice.options.contains { $0.key == slice.pick })
    }
  }
  @Test("What a lineup short of your best says") func gain() throws {
    #expect(TeamWords.gain(try read("superflex9", "lineup")[0]) == "+9.8 with 1 change")
    #expect(TeamWords.gain(try read("playoffs15", "lineup")[0]) == "+8.3 with 2 changes")
    #expect(TeamWords.gain(try read("wk13", "lineup")[0]) == nil)
    #expect(TeamWords.gain(try read("results13", "lineup")[0]) == nil)
    let one = try #require(try read("playoffs15", "lineup", LineupSlice.self)[0].elimination)
    #expect(TeamWords.elimination(one).hasPrefix("\(one.win.text) to beat Tight Leading."))
  }
  @Test("Every move is in one group, in the engine's order", arguments: try! Golden.leagues()) func groups(_ league: String) throws {
    let slice = try read(league, "waivers", WaiversSlice.self)[0]
    #expect(TeamWords.groups(slice.moves).flatMap(\.moves) == slice.moves)
  }
  @Test("A move says what to bid and who goes") func doing() throws {
    let add = try #require(try read("preseason", "waivers", WaiversSlice.self)[0].moves.first)
    #expect(TeamWords.doing(add) == "Bid $46, drop \(try #require(add.drop).short)")
    #expect(TeamWords.of(add.gainOf) == "pts/wk")
    #expect(TeamWords.budget(try #require(try read("wk13", "waivers", WaiversSlice.self)[0].faab)) == "$157 FAAB left, the most in your league")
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
