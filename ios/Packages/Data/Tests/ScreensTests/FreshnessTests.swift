import Foundation
import LeagueModel
import Testing
@testable import Screens

@Suite struct Ages {
  private static let now = Date(timeIntervalSince1970: 1_796_589_600)
  private func say(
    _ stage: League.Stage = .ready, ago: TimeInterval = 7200, current: Bool = true, scored: Date? = nil, refreshing: Bool = false, trouble: String? = nil
  ) -> Freshness {
    Freshness(
      stage: stage, at: Self.now.addingTimeInterval(-ago), current: current, scored: scored, refreshing: refreshing, trouble: trouble, now: Self.now,
      zone: TimeZone(identifier: "America/New_York")!, locale: Locale(identifier: "en_US"))
  }
  @Test("How old Week is, and what is being done about it") func freshness() {
    #expect(say(.opening(nil), current: false).text == "Last updated 2h ago, updating")
    #expect(say(current: false).text == "Last updated 2h ago")
    #expect(say(.failed("No network."), current: false) == say(.failed("No network.")))
    #expect(say(.failed("No network.")).text == "Last updated 2h ago. No network.")
    #expect(say(.failed("No network.")).retry)
    #expect(say(refreshing: true).text == "Updating")
    #expect(say(trouble: "Sleeper didn't answer.").retry)
    #expect(say(ago: 0).text.hasPrefix("Updated Dec 6"))
    #expect(say(ago: 0, scored: Self.now).text.hasPrefix("Scores from Dec 6"))
    // Read again since the last game ended.
    #expect(say(ago: 0, scored: Self.now.addingTimeInterval(-7200)).text.hasPrefix("Updated Dec 6"))
    #expect(say(ago: 3 * 86400).text.hasPrefix("Updated Dec 3"))
    #expect(say(ago: 3 * 86400, current: false).text == "Last updated 3d ago")
  }
}
