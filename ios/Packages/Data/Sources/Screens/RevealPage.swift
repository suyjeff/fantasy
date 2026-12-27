import Foundation
import Slices

/// How the reveal plays: the ranking from last place up, last place on its own, the middle fast, and the top three one at a
/// time, with a wait before the first. Each beat holds, and then the next one starts, so it can be stopped on any of them and
/// skipped to the last.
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

  public init(_ slice: RevealSlice) {
    let teams = Self.ranked(slice)
    // The empty places, for as long as it takes to see what they are.
    var beats = [Beat(landed: 0, hold: 0.9)]
    for (index, team) in teams.reversed().enumerated() {
      let place = teams.count - index
      if place == 1 { beats.append(Beat(landed: index, hold: 1.1)) }
      var hold = Self.isLast(place, of: teams.count) ? 1.1 : place > 6 ? 0.3 : place > 3 ? 0.45 : place > 1 ? 1.1 : 0
      // Yours stops the count, unless it is first and the count is over.
      if team.team.mine, place > 1 { hold += 0.9 }
      beats.append(Beat(landed: index + 1, hold: hold))
    }
    self.beats = beats
  }

  /// Who is on show over the ranking, by its place counted from the top: whoever has just come in, or nobody before the last
  /// place and the first.
  public func presents(_ teams: [RevealTeam], at beat: Int) -> Int? {
    let at = min(max(beat, 0), end)
    return at == 0 || beats[at].landed == beats[at - 1].landed ? nil : teams.count - beats[at].landed
  }
  /// In a league of three nobody is presented twice.
  public static func isLast(_ place: Int, of count: Int) -> Bool { count > 3 && place == count }
  public func landed(at beat: Int) -> Int { beats[min(max(beat, 0), end)].landed }

  public static func ranked(_ slice: RevealSlice) -> [RevealTeam] { slice.teams.sorted { $0.rank < $1.rank } }
  /// Whether the team in this place, counted from the top, is in by a beat.
  public func shows(place index: Int, of count: Int, at beat: Int) -> Bool { index >= count - landed(at: beat) }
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
  /// "5–2, W 126.6–118.5".
  public static func line(_ team: RevealTeam) -> String {
    let game = team.result.flatMap { result in team.points.isNone ? nil : "\(result.rawValue) \(team.points.text)–\(team.oppPoints.text)" }
    return [team.record, game].compactMap { $0 }.joined(separator: ", ")
  }

  /// The parts by name.
  public static func short(_ part: PowerLine.Part.Component) -> String {
    switch part {
    case .allPlay: "All-play"
    case .points: "Scoring"
    case .recent: "Last 3"
    case .roster: "Roster"
    case .efficiency: "Efficiency"
    }
  }

  public static func reason(_ reason: RevealTeam.Reason) -> String { reason.parts.map(\.text).joined() }
  /// "Sat Young (20.2) for Lawrence (16.4)".
  public static func miss(_ miss: RevealTeam.Mis) -> String {
    "Sat \(miss.sat.short) (\(miss.satPts.text)) for \(miss.started.short) (\(miss.startedPts.text))" + (miss.decisive ? ", which cost the game" : "")
  }
  /// "Was 90%": the playoff odds before the week, beside what they are after it.
  public static func odds(_ team: RevealTeam) -> String? { team.oddsBefore.flatMap { $0.isNone ? nil : "Was \($0.text)" } }
  /// "Mono Labels, 6th to 4th".
  public static func who(_ award: RevealSlice.Award) -> String {
    [award.team?.name ?? award.player?.name, award.note].compactMap { $0 }.joined(separator: ", ")
  }
  public static func value(_ award: RevealSlice.Award) -> String { [award.value.text, award.unit].compactMap { $0 }.joined(separator: " ") }
}

/// What the phone says when the next Power Rank comes out, and when. It names no team: nothing in it could be known before then.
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
