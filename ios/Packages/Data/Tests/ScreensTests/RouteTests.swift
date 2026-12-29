import Foundation
import Testing
@testable import Screens

@Suite struct Routes {
  static let all: [Route] = [.tab(.league), .player("4034"), .player("KC"), .team("4"), .matchup("4", "8"), .matchup("4", "8", week: 12), .game("13:KC@LAR"), .settings, .plays, .part(.waivers), .startSit(["1", "KC"]), .startSit(["1", "2", "3", "4"]), .waiver("4034"), .trade("12|2449,7553>6770"), .bracket, .recap(1), .champions, .season, .method, .share("12|2449,7553>6770"), .compare, .paths("4")]

  @Test("A route comes back from its path and from JSON", arguments: all) func round(_ route: Route) throws {
    #expect(Route(path: route.path) == route)
    #expect(try JSONDecoder().decode(Route.self, from: JSONEncoder().encode(route)) == route)
  }
  @Test("What isn't a place opens nothing", arguments: ["", "player", "player/", "player/1/2", "matchup/4", "nowhere", "/week", "settings/data", "startsit", "startsit/1", "startsit/1/2/3/4/5", "waiver", "trade/12", "trade/12|>6770", "trade/12|1>", "recap", "recap/x", "recap/-1"])
  func bad(_ path: String) { #expect(Route(path: path) == nil) }

  @Test("What is on screen is the last tray opened, then the one before, then the tab") func trail() {
    var trail = Trail()
    #expect(trail.shown == .tab(.week))
    trail.open(.player("1"))
    #expect(!trail.goesBack)
    trail.open(.player("1"))
    trail.open(.team("4"))
    #expect(trail.trays == [.player("1"), .team("4")])
    #expect(trail.goesBack)
    trail.back()
    #expect(trail.shown == .player("1"))
    trail.back()
    trail.back()
    #expect(trail.tray == nil)
    trail.open(.game("1:A@B"))
    trail.open(.tab(.team))
    #expect(trail.shown == .tab(.team))
    #expect(trail.trays.isEmpty)
  }
  @Test("A tab stays on the page it was left on") func parts() {
    var trail = Trail()
    #expect(trail.part(of: .team) == .lineup)
    #expect(trail.part(of: .week) == nil)
    trail.open(.part(.waivers))
    #expect(trail.shown == .tab(.team))
    trail.open(.waiver("1"))
    trail.open(.tab(.week))
    trail.open(.tab(.team))
    #expect(trail.part(of: .team) == .waivers)
    #expect(trail.trays.isEmpty)
  }
  @Test("A look is as tall as it needs, until that is most of the screen") func height() {
    #expect(TrayHeight(.look, content: 300.2, screen: 874) == .fits(301))
    #expect(TrayHeight(.look, content: 700, screen: 874) == .scrolls)
    #expect(TrayHeight(.look, content: 0, screen: 874) == .scrolls)
    #expect(TrayHeight(.read, content: 300, screen: 874) == .scrolls)
  }
}
