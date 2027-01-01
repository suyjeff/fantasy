import Foundation
import Golden
import Slices
import Testing

/// A screen with its types put away, so all thirty can be walked.
struct AnyScreen: Sendable {
  let name: String
  /// Decoded as the screen's argument or slice, then encoded again.
  let arg: @Sendable (JSON) throws -> JSON
  let slice: @Sendable (JSON) throws -> JSON

  init<Arg, Slice>(_ screen: Screen<Arg, Slice>) {
    name = screen.name.rawValue
    arg = { try Self.again(Arg.self, $0) }
    slice = { try Self.again(Slice.self, $0) }
  }

  static func again<T: Codable>(_: T.Type, _ json: JSON) throws -> JSON {
    try JSON(JSONEncoder().encode(JSONDecoder().decode(T.self, from: json.data())))
  }

  static let all: [AnyScreen] = [
    .init(.week), .init(.pastWeek), .init(.matchup), .init(.game), .init(.plays), .init(.widget), .init(.lineup), .init(.startSit), .init(.waivers),
    .init(.freeAgents), .init(.streamers), .init(.waiver), .init(.roster), .init(.tradeIdeas), .init(.targets), .init(.deal),
    .init(.editDeal), .init(.dealRoster), .init(.compare), .init(.openTrade), .init(.shareTrade), .init(.power), .init(.standings), .init(.race), .init(.whatIf), .init(.playSeason), .init(.method),
    .init(.paths), .init(.bracket), .init(.roundRecap), .init(.reveal), .init(.team), .init(.players), .init(.search),
    .init(.player), .init(.settings),
  ]
}

/// One way to change a value, at one place in it.
struct Change {
  /// The place, with every item of a list as one: "rows[].player.id".
  let path: String
  let field: String
  let changed: JSON
}

extension JSON {
  /// This value with each field gone in turn.
  var cuts: [Change] {
    walk { object, key in
      var rest = object
      rest[key] = nil
      return .object(rest)
    }
  }
  /// This value with each piece of text turned to one no enum has.
  var garbled: [Change] {
    walk { object, key in
      guard case .string = object[key] else { return nil }
      return .object(object.merging([key: .string("no such value")]) { $1 })
    }
  }

  private func walk(_ path: String = "", _ change: ([String: JSON], String) -> JSON?) -> [Change] {
    switch self {
    case .object(let object):
      return object.keys.sorted().flatMap { key in
        let here = change(object, key).map { [Change(path: "\(path).\(key)", field: key, changed: $0)] } ?? []
        return here + object[key]!.walk("\(path).\(key)", change).map {
          Change(path: $0.path, field: $0.field, changed: .object(object.merging([key: $0.changed]) { $1 }))
        }
      }
    case .array(let items):
      // The first of each kind of item is enough: they are all one type.
      var seen = Set<String>()
      return items.indices.flatMap { i in
        items[i].walk("\(path)[]", change).filter { seen.insert($0.path).inserted }.map { found in
          var all = items
          all[i] = found.changed
          return Change(path: found.path, field: found.field, changed: .array(all))
        }
      }
    default: return []
    }
  }
}

@Suite struct Fixtures {
  @Test("Every screen has its files, and no file is without a screen") func names() throws {
    let names = ScreenName.allCases.map(\.rawValue).sorted()
    #expect(AnyScreen.all.map(\.name).sorted() == names)
    let leagues = try Golden.leagues()
    #expect(leagues.count == 8)
    for league in leagues { #expect(try Golden.screens(league) == names, "\(league)") }
  }

  @Test("Every answer and what it was asked decode, and encode to the same JSON", arguments: AnyScreen.all.indices)
  func roundTrip(_ i: Int) throws {
    let screen = AnyScreen.all[i]
    for league in try Golden.leagues() {
      for (n, one) in try Golden.cases(league, screen.name).enumerated() {
        let at = "\(league)/\(screen.name).json \(n)"
        #expect(try screen.arg(one.arg).differences(from: one.arg, at: "arg") == [], "\(at)")
        #expect(try screen.slice(one.out).differences(from: one.out, at: "out") == [], "\(at)")
      }
    }
  }

  @Test("No field can go missing, null ones too", arguments: AnyScreen.all.indices)
  func cuts(_ i: Int) throws {
    let screen = AnyScreen.all[i]
    var seen = Set<String>()
    for league in try Golden.leagues() {
      for one in try Golden.cases(league, screen.name) {
        for cut in one.out.cuts where seen.insert(cut.path).inserted {
          #expect(throws: DecodingError.self, "\(league)/\(screen.name)\(cut.path)") { try screen.slice(cut.changed) }
        }
      }
    }
    // No golden league has a playoff round to look back on; `Calls.recap` stands in.
    #expect(seen.isEmpty == (screen.name == "roundRecap"))
  }

  @Test("A word an enum doesn't know is refused wherever there is one") func words() throws {
    var refused = Set<String>()
    var seen = Set<String>()
    for league in try Golden.leagues() {
      for screen in AnyScreen.all {
        for one in try Golden.cases(league, screen.name) {
          for change in one.out.garbled where seen.insert(screen.name + change.path).inserted {
            if (try? screen.slice(change.changed)) == nil { refused.insert(change.field) }
          }
        }
      }
    }
    #expect(refused.sorted() == [
      "action", "basis", "clinch", "graded", "horizon", "key", "kind", "leverageState", "luck", "matchup", "mode",
      "oddsState", "own", "phase", "pick", "provider", "result", "risk", "scope", "search", "side", "sort", "state", "strength",
      "tier", "tone", "totalFrom", "unit", "why",
    ])
  }
}

@Suite struct Calls {
  func json(_ value: some Encodable) throws -> JSON { try JSON(JSONEncoder().encode(value)) }

  @Test("A grade is one object, and none is left out") func grade() throws {
    let trade = TradeArg(partner: "3", give: ["1"], get: ["2"])
    #expect(try json(GradeArg(trade, .maybe, why: .fit)) == JSON(#"{"partner":"3","give":["1"],"get":["2"],"grade":"maybe","why":"fit"}"#))
    #expect(try json(GradeArg(trade, nil)) == JSON(#"{"partner":"3","give":["1"],"get":["2"]}"#))
  }

  @Test("Live replies go in as they were sent") func live() throws {
    let sent = LiveArg(league: "77", week: 13, at: Timestamp(milliseconds: 5), board: Data(#"{"events":[]}"#.utf8), matchups: Data("[1]".utf8))
    #expect(try JSON(sent.json()) == JSON(#"{"league":"77","week":13,"at":5,"board":{"events":[]},"schedule":null,"stats":null,"matchups":[1]}"#))
  }

  /// Decodes and encodes to itself, and with any field gone doesn't decode.
  func same<T: Codable>(_ type: T.Type, _ sent: JSON) throws {
    #expect(try AnyScreen.again(type, sent) == sent)
    for cut in sent.cuts { #expect(throws: DecodingError.self, "\(cut.path)") { try AnyScreen.again(type, cut.changed) } }
  }
  func same<T: Codable>(_ type: T.Type, _ text: String) throws { try same(type, JSON(text)) }

  @Test("A round's recap, which no fixture has") func recap() throws {
    let bracket = try #require(Golden.cases("playoffs15", "bracket").first).out
    let game = bracket["winners"]["rounds"].items[0]["games"].items[0]
    let title = JSON.object(["team": game["a"]["team"], "now": game["a"]["win"], "was": .null])
    try same(RoundRecapSlice.self, .object([
      "name": .string("Semifinals"), "weeks": .array([.number(15)]), "done": .bool(true), "games": .array([game]),
      "title": .array([title]), "champion": .null,
    ]))
  }

  @Test("Loading, jobs and refreshes read as the engine writes them") func loading() throws {
    try same(LoadedSlice.self, #"{"leagueId":"1","league":"L","season":"2026","week":13,"teams":[{"id":"4","name":"T","owner":"O"}],"me":null,"warnings":["w"],"at":1796000000000,"saved":true}"#)
    try same(RefreshSlice.self, #"{"change":"figures","unread":null,"at":1796000000000}"#)
    try same(RefreshSlice.self, #"{"change":"none","unread":1796000000000,"at":null}"#)
    try same(PollSlice.self, #"{"poll":true,"wake":1796000000000,"settled":false,"from":{"league":"1","week":13,"board":"https://a/b?c=1","schedule":null,"stats":"https://a/s","matchups":null,"every":60000,"gap":30000}}"#)
    try same(JobSlice.self, #"{"id":"season-1","state":"running","changed":false,"screens":["week","race"],"error":null}"#)
    #expect(try json(LoadArg(username: "u", leagueId: "1")) == JSON(#"{"provider":"sleeper","username":"u","leagueId":"1"}"#))
    #expect(try json(Job.revealOdds(.init(week: 3)).arg) == JSON(#"{"week":3}"#))
  }

  @Test("An instant keeps its milliseconds") func time() {
    let at = Timestamp(milliseconds: 1_796_212_800_123)
    #expect(Timestamp(at.date) == at)
  }
}
