import Foundation
import Glances
import Golden
import Slices
import Testing
@testable import Screens

@Suite struct Glances {
  private let zone = TimeZone(identifier: "America/New_York")!, locale = Locale(identifier: "en_US")
  /// A Sunday, 3:42 PM Eastern.
  private let sunday = Date(timeIntervalSince1970: 1_796_589_720)
  private func plain(_ text: String) -> String { text.replacingOccurrences(of: "\u{202F}", with: " ") }

  @Test("A widget says what Week says", arguments: try! Golden.leagues()) func saysWeek(_ league: String) throws {
    for one in try Golden.cases(league, "week") {
      let week = try JSONDecoder().decode(WeekSlice.self, from: one.out.data())
      let glance = Glance(week, at: sunday)
      #expect((glance.mine == nil) == (week.matchup == nil))
      guard let row = week.matchup, let mine = glance.mine, let theirs = glance.theirs else { continue }
      #expect([mine.score, theirs.score] == [row.a.score.value.text, row.b.score.value.text])
      #expect([mine.name, theirs.name] == [row.a.team.name, row.b.team.name])
      #expect([mine.kind, theirs.kind] == [row.a.score.kind, row.b.score.kind])
      #expect(mine.win == (row.a.win.isNone ? nil : row.a.win.text) && mine.share == row.a.win.n)
    }
  }

  @Test("It says its age, shorter the older it is") func age() {
    let glance = Glance(title: "Week 13", mine: nil, theirs: nil, at: sunday)
    func age(_ hours: Double) -> String { plain(glance.age(sunday.addingTimeInterval(hours * 3600), zone: zone, locale: locale)) }
    #expect(age(1) == "3:42 PM")
    #expect(age(12) == "Sun 3:42 PM" || age(12) == "Sun, 3:42 PM", "\(age(12))")
    #expect(age(24 * 8) == "Dec 6")
    // Each turn is the first moment it reads differently.
    let turns = glance.turns(after: sunday, zone: zone)
    #expect(turns.count == 3)
    for turn in turns where turn != sunday.addingTimeInterval(86400) {
      #expect(glance.age(turn.addingTimeInterval(-1), zone: zone, locale: locale) != glance.age(turn, zone: zone, locale: locale))
    }
    #expect(glance.turns(after: sunday.addingTimeInterval(30 * 86400), zone: zone).isEmpty)
  }

  @Test("A score with a game on is old in ten minutes, and anything else in a day") func old() {
    func glance(_ kind: ScoreKind) -> Glance { Glance(title: "Week 13", mine: .init(name: "A", kind: .final, score: "1"), theirs: .init(name: "B", kind: kind, score: "2"), at: sunday) }
    #expect(!glance(.live).isOld(sunday.addingTimeInterval(599)) && glance(.live).isOld(sunday.addingTimeInterval(600)))
    #expect(!glance(.proj).isOld(sunday.addingTimeInterval(86399)) && glance(.proj).isOld(sunday.addingTimeInterval(86400)))
    // The widget is drawn again then.
    #expect(glance(.live).turns(after: sunday, zone: zone).first == sunday.addingTimeInterval(600))
  }

  @Test("It is read back as it was written, until it is cleared") func kept() throws {
    let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: folder) }
    #expect(Glance.read(in: folder) == nil)
    let glance = Glance(title: "Week 13", mine: .init(name: "Dense Tables", kind: .live, score: "39.7", win: "28%", share: 0.28, left: "3 left"), theirs: nil, at: sunday)
    try glance.write(in: folder)
    #expect(Glance.read(in: folder) == glance)
    Glance.clear(in: folder)
    #expect(Glance.read(in: folder) == nil)
  }

  @Test("The app and its widgets name one folder") func group() {
    #expect(Glance.group(of: "com.sujeff.ceeemcee") == "group.com.sujeff.ceeemcee")
    #expect(Glance.group(of: "com.sujeff.ceeemcee.home.widgets") == "group.com.sujeff.ceeemcee.home")
  }
}
