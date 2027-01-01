import Foundation
import Slices

/// What the widgets show of the league that is open: your matchup as Week had it, already in words, and when that was. The app
/// writes it and the widgets only draw it.
public struct Glance: Codable, Equatable, Sendable {
  public struct Side: Codable, Equatable, Sendable {
    /// The team's, which its colour is by.
    public var id: String?
    public var name: String
    public var kind: ScoreKind
    public var score: String
    /// "65%", and as a share of one. Nil with no odds.
    public var win: String?
    public var share: Double?
    /// "8 to play", "3 playing", "All played", "Final".
    public var left: String?

    public init(id: String? = nil, name: String, kind: ScoreKind, score: String, win: String? = nil, share: Double? = nil, left: String? = nil) {
      (self.id, self.name, self.kind, self.score, self.win, self.share, self.left) = (id, name, kind, score, win, share, left)
    }
  }

  /// "Week 13", or the round in the playoffs.
  public var title: String
  /// Nil with no game to show: a bye, or out of season.
  public var mine: Side?
  public var theirs: Side?
  public var at: Date

  public init(title: String, mine: Side?, theirs: Side?, at: Date) {
    (self.title, self.mine, self.theirs, self.at) = (title, mine, theirs, at)
  }

  /// When it was, short enough for a widget: the time today, the day too this week, and then only the date.
  public func age(_ now: Date, zone: TimeZone = .current, locale: Locale = .current) -> String {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = zone
    let style = Date.FormatStyle(locale: locale, calendar: calendar, timeZone: zone)
    let days = calendar.dateComponents([.day], from: calendar.startOfDay(for: at), to: calendar.startOfDay(for: now)).day ?? 0
    if days <= 0 { return at.formatted(style.hour().minute()) }
    return at.formatted(days < 7 ? style.weekday(.abbreviated).hour().minute() : style.month(.abbreviated).day())
  }
  /// Whether it has to say its age: after ten minutes with a game on, when the score has moved, and otherwise after a day.
  public func isOld(_ now: Date) -> Bool { now >= lasts }
  private var lasts: Date { at.addingTimeInterval([mine?.kind, theirs?.kind].contains(.live) ? 600 : 86400) }
  /// When it reads differently though nothing new came: once it is old, at the next midnight, and a week after it was.
  public func turns(after now: Date, zone: TimeZone = .current) -> [Date] {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = zone
    let days = [1, 7].compactMap { calendar.date(byAdding: .day, value: $0, to: calendar.startOfDay(for: at)) }
    return ([lasts] + days).filter { $0 > now }.sorted()
  }

  // ---------- Where it is kept ----------

  /// The folder the app and its widgets share. Without the entitlement there is none, and the widgets have nothing to show.
  public static let group = group(of: Bundle.main.bundleIdentifier ?? "")
  /// The app's own identifier after "group.", which the project builds from the same setting (`APP_ID`).
  package static func group(of bundle: String) -> String { "group." + (bundle.hasSuffix(".widgets") ? String(bundle.dropLast(8)) : bundle) }
  private static let file = "glance.json"

  public static func read(in folder: URL) -> Glance? {
    (try? Data(contentsOf: folder.appending(path: file))).flatMap { try? JSONDecoder().decode(Glance.self, from: $0) }
  }
  public func write(in folder: URL) throws {
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    try JSONEncoder().encode(self).write(to: folder.appending(path: Self.file), options: .atomic)
  }
  public static func clear(in folder: URL) { try? FileManager.default.removeItem(at: folder.appending(path: file)) }

  /// What a widget's tap opens: Week.
  public static let link = URL(string: "ceeemcee:week")!
}
