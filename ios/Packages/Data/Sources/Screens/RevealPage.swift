import Foundation
import Slices

/// How the reveal plays: the model's face, then the ranking from last place up, slower toward the top. Each beat holds,
/// and then the next one starts, so it can be stopped on any of them and skipped to the last.
public struct RevealStage: Equatable, Sendable {
  public struct Beat: Equatable, Sendable {
    /// How many teams are in, counted from last place.
    public var landed: Int
    /// Seconds until the next one.
    public var hold: Double
  }
  public let beats: [Beat]
  /// The last beat: everyone is in.
  public var end: Int { beats.count - 1 }

  static let face = 2.0

  public init(_ slice: RevealSlice) {
    let teams = Self.ranked(slice)
    var beats = [Beat(landed: 0, hold: Self.face)]
    for (index, team) in teams.reversed().enumerated() {
      let place = teams.count - index
      var hold = place > 6 ? 0.28 : place > 3 ? 0.42 : place == 3 ? 0.8 : place == 2 ? 1.2 : 0
      // Yours stops the count, unless it is first and the count is over.
      if team.team.mine, place > 1 { hold += 0.9 }
      beats.append(Beat(landed: index + 1, hold: hold))
    }
    self.beats = beats
  }

  public static func ranked(_ slice: RevealSlice) -> [RevealTeam] { slice.teams.sorted { $0.rank < $1.rank } }
  /// Whether the team in this place, counted from the top, is in by a beat.
  public func shows(place index: Int, of count: Int, at beat: Int) -> Bool { index >= count - beats[min(max(beat, 0), end)].landed }
}

public enum RevealWords {
  /// "▲2", "▼1", or nothing for a team that held.
  public static func move(_ team: RevealTeam) -> String? { team.move == 0 ? nil : "\(team.move > 0 ? "▲" : "▼")\(abs(team.move))" }
  /// "Up from 6", "Down from 8", "Held".
  public static func from(_ team: RevealTeam) -> String { team.move == 0 ? "Held" : "\(team.move > 0 ? "Up" : "Down") from \(team.before)" }
  /// "Beat Plex Sans 126.6–118.5".
  public static func result(_ team: RevealTeam) -> String? {
    guard let opponent = team.opponent, let result = team.result, !team.points.isNone else { return nil }
    let word = result == .win ? "Beat" : result == .loss ? "Lost to" : "Tied"
    return "\(word) \(opponent.name) \(team.points.text)–\(team.oppPoints.text)"
  }
  public static func reason(_ reason: RevealTeam.Reason) -> String { reason.parts.map(\.text).joined() }
  /// "Sat Young (20.2) for Lawrence (16.4)".
  public static func miss(_ miss: RevealTeam.Mis) -> String {
    "Sat \(miss.sat.short) (\(miss.satPts.text)) for \(miss.started.short) (\(miss.startedPts.text))" + (miss.decisive ? ", which cost the game" : "")
  }
  /// "90% to 87%".
  public static func odds(_ team: RevealTeam) -> String? {
    guard let before = team.oddsBefore, let after = team.oddsAfter, !after.isNone else { return nil }
    return "\(before.text) to \(after.text)"
  }
  /// "Mono Labels, No. 6 → No. 4".
  public static func who(_ award: RevealSlice.Award) -> String {
    [award.team?.name ?? award.player?.name, award.note].compactMap { $0 }.joined(separator: ", ")
  }
  public static func value(_ award: RevealSlice.Award) -> String { [award.value.text, award.unit].compactMap { $0 }.joined(separator: " ") }
}

/// What the phone says when the next Power Rank drops, and when. It names no team: nothing in it could be known before then.
public struct RevealNotice: Equatable, Sendable {
  public let title: String
  public let body: String
  public let at: Date
  /// Opens the reveal.
  public let link: URL?

  /// Nil with nothing on its way.
  public init?(_ slice: WeekSlice, _ settings: SettingsSlice, now: Date) {
    guard let hold = slice.reveal.hold, hold.at.date > now else { return nil }
    title = "Week \(hold.week) Power Rank Is In"
    body = slice.league
    at = hold.at.date
    var link = URLComponents(string: "https://ff.sujeff.com/")
    link?.queryItems = [
      URLQueryItem(name: "league", value: settings.leagueId.rawValue), URLQueryItem(name: "season", value: settings.season),
      URLQueryItem(name: "reveal", value: hold.week == 1 ? "01" : "\(hold.week)"),
    ]
    self.link = link?.url
  }
}
