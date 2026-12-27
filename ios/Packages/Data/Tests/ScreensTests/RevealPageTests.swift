import Foundation
import Golden
import Slices
import Testing
@testable import Screens

@Suite struct RevealPages {
  private func reveals(_ league: String) throws -> [RevealSlice] {
    try Golden.cases(league, "reveal").map { try JSONDecoder().decode(RevealSlice.self, from: $0.out.data()) }
  }

  @Test("It counts up from last place and ends with everyone in", arguments: try! Golden.leagues()) func counts(_ league: String) throws {
    for slice in try reveals(league) where !slice.teams.isEmpty {
      let stage = RevealStage(slice), teams = RevealStage.ranked(slice)
      #expect(teams.map(\.rank) == Array(1...teams.count))
      #expect(stage.beats.map(\.landed) == Array(0..<teams.count) + [teams.count - 1, teams.count])
      #expect(stage.presents(teams, at: stage.end) == .team(0) && stage.presents(teams, at: stage.end - 1) == .first)
      #expect(stage.presents(teams, at: 1) == .team(teams.count - 1))
      let mine = teams.firstIndex { $0.team.mine }.map { teams.count - $0 }
      #expect(stage.presents(teams, at: 2) == (mine == 2 ? .team(teams.count - 2) : .middle))
      #expect(teams.indices.allSatisfy { !stage.shows(place: $0, of: teams.count, at: 0) })
      #expect(teams.indices.filter { stage.shows(place: $0, of: teams.count, at: 1) } == [teams.count - 1])
      #expect(teams.indices.allSatisfy { stage.shows(place: $0, of: teams.count, at: stage.end) })
      let total = stage.beats.map(\.hold).reduce(0, +)
      #expect(total > 5 && total < 10, "\(total) s")
    }
  }
  @Test("The notice comes as the next one drops, and its link is that week's", arguments: try! Golden.leagues()) func notice(_ league: String) throws {
    for one in try Golden.cases(league, "week") {
      let slice = try JSONDecoder().decode(WeekSlice.self, from: one.out.data())
      let settings = try JSONDecoder().decode(SettingsSlice.self, from: try #require(try Golden.cases(league, "settings").first).out.data())
      guard let hold = slice.reveal.hold else {
        #expect(RevealNotice(slice, settings, now: .distantPast) == nil)
        continue
      }
      let notice = try #require(RevealNotice(slice, settings, now: hold.at.date.addingTimeInterval(-1)))
      #expect(notice.at == hold.at.date)
      let link = try #require(notice.link.flatMap { SharedLink($0) })
      #expect(link.what == .reveal(week: hold.week) && link.league == settings.leagueId)
      #expect(RevealNotice(slice, settings, now: hold.at.date) == nil)
    }
  }
  @Test("A week that hasn't dropped has no ranking in it") func held() throws {
    let slices = try reveals("wk13")
    #expect(slices[0].teams.count == 12)
    #expect(slices[1].teams.isEmpty && slices[1].from.isEmpty && slices[1].awards.isEmpty && slices[1].games.isEmpty)
    #expect(slices[1].note != nil)
  }
  @Test("What a team's week was") func words() throws {
    let teams = RevealStage.ranked(try reveals("wk13")[0])
    let first = teams[0]
    #expect(RevealWords.from(first) == "Held" && RevealWords.move(first) == nil)
    #expect(RevealWords.result(first) == "Lost to Plex Sans 118.5–126.6")
    #expect(RevealWords.reason(first.reasons[0]) == "Upset by Plex Sans as a 64% favorite")
    #expect(first.miss.map(RevealWords.miss) == "Sat Young (20.2) for Lawrence (16.4)")
    #expect(RevealWords.odds(first) == "90% to 87%")
    #expect(RevealWords.line(first).hasSuffix(" · L 118.5–126.6"))
    // The composite is what the ranking sorts by.
    #expect(teams.allSatisfy { abs($0.parts.reduce(0) { $0 + $1.share } - 1) < 0.001 })
    #expect(zip(teams, teams.dropFirst()).allSatisfy { RevealWords.sum($0) >= RevealWords.sum($1) - 0.001 })
    let riser = try #require(teams.first { $0.team.id == "3" })
    #expect(RevealWords.move(riser) == "▲2" && RevealWords.from(riser) == "Up from 6")
  }
}
