import Slices

/// What a player's tray says. Every figure comes from the slice as it is written there.
public enum PlayerWords {
  /// "QB, Washington", from his team's name.
  public static func about(_ player: PlayerRef, team: (String) -> String) -> String {
    player.unit ? "Defense" : [player.pos, player.nfl.map(team)].compactMap { $0 }.joined(separator: ", ")
  }
  /// For VoiceOver: "On your team", "On Dot Grid", or where he stands.
  public static func whose(_ owner: TeamRef?, standing: String) -> String {
    if let owner { return owner.mine ? "On your team" : "On \(owner.name)" }
    return standing == "Your team" ? "On your team" : standing == "Free agent" || standing.hasPrefix("On waivers") ? self.standing(standing) : "On \(standing)"
  }
  /// "On waivers until Friday" for "On waivers, clears Fri", and any other as it is.
  public static func standing(_ standing: String) -> String {
    let parts = standing.components(separatedBy: ", clears ")
    guard parts.count == 2 else { return standing }
    let days = ["Sun": "Sunday", "Mon": "Monday", "Tue": "Tuesday", "Wed": "Wednesday", "Thu": "Thursday", "Fri": "Friday", "Sat": "Saturday"]
    return "\(parts[0]) until \(days[parts[1]] ?? parts[1])"
  }
  /// "Beat his projection in 4 of 9 games", over the weeks he played and had one.
  public static func beat(_ slice: PlayerSlice) -> String? {
    let played = slice.weeks.compactMap { week in week.actual.flatMap { actual in week.projected.map { (actual, $0) } } }.filter { $0.0 != 0 && $0.1 > 0 }
    guard played.count > 1 else { return nil }
    return "Beat \(slice.player.unit ? "its" : "his") projection in \(played.filter { $0.0 > $0.1 }.count) of \(played.count) games"
  }
  /// An injury report's letters in words. Nil for a player who isn't on it.
  public static func status(_ player: PlayerRef) -> String? {
    player.injury.map { ["Q": "Questionable", "D": "Doubtful", "O": "Out", "OUT": "Out", "IR": "Injured reserve", "PUP": "PUP list", "SUS": "Suspended", "NA": "Not active", "DNR": "Did not report", "COV": "COVID list"][$0.uppercased()] ?? $0 }
  }
  /// What the figure for the week is of: "Sun @ TEN", "Q4 9:01", "Final vs KC".
  public static func now(_ slice: PlayerSlice) -> String {
    let day = slice.day?.split(separator: ",").first.map(String.init)
    // While he plays, the game is in the title of his stats under it: the clock and it would take two lines.
    if slice.score?.kind == .live { return slice.clock ?? "Live" }
    let words = [slice.game, slice.score?.kind == .final ? "Final" : day].compactMap { $0 }.joined(separator: ", ")
    return words.isEmpty ? "Week \(slice.week)" : words
  }
  /// "Week 13 @ ATL" while he plays, "Week 13 Stats" after.
  public static func stats(_ slice: PlayerSlice) -> String {
    if slice.score?.kind == .live, let game = slice.game { "Week \(slice.week) \(game)" } else { "Week \(slice.week) Stats" }
  }
  public struct Stat: Equatable, Sendable {
    public var label: String
    /// "18 car, 99 yd, 1 TD".
    public var text: String?
    public var points: String
  }
  /// His box score by part with what each was worth, then where he is heading and what was expected of him.
  public static func box(_ slice: PlayerSlice) -> [Stat] {
    slice.line.map { Stat(label: $0.label, text: $0.text.isEmpty ? nil : $0.text, points: $0.pts.text) }
      + [("Projected final", slice.heading.flatMap { $0.isNone ? nil : $0.text }), ("Pregame projection", pregame(slice))].compactMap { label, points in points.map { Stat(label: label, points: $0) } }
  }
  public static func isOff(_ slice: PlayerSlice) -> Bool { slice.game == "BYE" }
  /// What was projected before a game that is under way or over.
  public static func pregame(_ slice: PlayerSlice) -> String? {
    slice.score == nil || slice.score?.kind == .proj || slice.proj.ours.isNone ? nil : slice.proj.ours.text
  }
  /// Sleeper's projection, when it is a point or more off ours.
  public static func sleeper(_ slice: PlayerSlice) -> String? {
    guard let ours = slice.proj.ours.n, let theirs = slice.proj.sleeper.n, abs(ours - theirs) >= 1 else { return nil }
    return slice.proj.sleeper.text
  }

  /// A week still to come.
  public struct Ahead: Equatable, Sendable {
    public var week: Int
    /// Nil in a bye.
    public var opponent: String?
    public var projected: Double?
    public var playoff: Bool
  }
  /// The weeks after the one his large figure is for, or from it on when he has none yet.
  public static func ahead(_ slice: PlayerSlice) -> [Ahead] {
    slice.weeks.filter { $0.actual == nil && ($0.week > slice.week || $0.week == slice.week && slice.game == nil) }.map { week in
      Ahead(
        week: week.week, opponent: week.label?.split(separator: " ").last.map(String.init), projected: week.projected,
        playoff: slice.schedule.contains { $0.week == week.week && $0.playoff })
    }
  }

  /// "Week 8 vs DEN", or "Week 8" with no opponent known.
  public static func week(_ week: PlayerSlice.WeekPoints) -> String { ["Week \(week.week)", week.label].compactMap { $0 }.joined(separator: " ") }

  // ---------- Your read ----------

  /// Whether there is anything to have a read on: not with no points ahead of him, unless you had one already.
  public static func readable(_ slice: PlayerSlice) -> Bool {
    guard let yours = slice.yours else { return false }
    return yours.pct != 0 || (yours.proj.n ?? 0) > 0 || (slice.perWeek.n ?? 0) > 0
  }
  /// The model's figure for the week the read is on, whatever the read is. Nil when it has none.
  public static func model(_ slice: PlayerSlice) -> String? {
    guard let yours = slice.yours, yours.week == slice.week, !slice.proj.ours.isNone else { return nil }
    return slice.proj.ours.text
  }
  /// Yours beside it: nil with no read, or no points that week for it to move.
  public static func yours(_ slice: PlayerSlice) -> String? {
    guard let yours = slice.yours, yours.pct != 0, (yours.proj.n ?? 0) > 0 else { return nil }
    return yours.proj.text
  }
}

extension PlayerSlice.YourRead {
  /// How long a new one lasts until you say: the week, or the season for a player with no points this week to move.
  public var lasts: ReadScope { pct == 0 && (proj.n ?? 0) <= 0 ? .season : scope }
  /// Which of the stops it stands at: the nearest, for one set where the stops were others.
  public var stop: Int { stops.indices.min { abs(stops[$0].pct - pct) < abs(stops[$1].pct - pct) } ?? 0 }
}
