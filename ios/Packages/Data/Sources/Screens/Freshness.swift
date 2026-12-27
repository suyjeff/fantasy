import Foundation
import LeagueModel

/// Week’s last line, or its first when something is wrong: how old what is on it is, and what is being done about that.
public struct Freshness: Equatable, Sendable {
  public var text: String
  /// Something went wrong that can be tried again.
  public var retry: Bool

  /// `at` and `current` are the week's (`Shown`), `scored` when scores last landed: the newer of the two is said.
  public init(
    stage: League.Stage, at: Date, current: Bool, scored: Date?, refreshing: Bool, trouble: String?, now: Date,
    zone: TimeZone = .current, locale: Locale = .current
  ) {
    func say(_ date: Date) -> String {
      var calendar = Calendar(identifier: .gregorian)
      calendar.timeZone = zone
      var style = Date.FormatStyle(locale: locale, calendar: calendar, timeZone: zone).hour().minute()
      if !calendar.isDate(date, inSameDayAs: now) { style = style.month(.abbreviated).day() }
      return date.formatted(style)
    }
    let age = "Last updated \(Self.age(at, now))"
    if case .failed(let why) = stage {
      (text, retry) = ("\(age). \(why)", true)
    } else if refreshing || stage != .ready {
      // The scores have an age of their own, and come through whatever else is being read.
      (text, retry) = (current || now.timeIntervalSince(at) < 60 ? "Updating" : "\(age), updating", false)
    } else if let trouble {
      (text, retry) = ("\(age). \(trouble)", true)
    } else if let scored, scored >= at {
      (text, retry) = ("Scores from \(say(scored))", false)
    } else {
      (text, retry) = (current ? "Updated \(say(at))" : age, false)
    }
  }

  /// "just now", "5m ago", "3h ago", "2d ago".
  static func age(_ date: Date, _ now: Date) -> String {
    let minutes = Int(max(0, now.timeIntervalSince(date)) / 60)
    if minutes < 1 { return "just now" }
    if minutes < 60 { return "\(minutes)m ago" }
    return minutes < 48 * 60 ? "\(minutes / 60)h ago" : "\(minutes / (24 * 60))d ago"
  }
}
