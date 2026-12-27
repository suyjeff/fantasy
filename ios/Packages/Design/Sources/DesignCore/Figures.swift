import Foundation

/// The few figures the phone writes itself: what a finger on a chart points at. Every other figure arrives written, in a
/// slice, so the apps can't disagree. These two follow `fmt` and `fmtSigned` in src/shared.
public enum Figures {
  public static func points(_ value: Double?) -> String {
    guard let value, value.isFinite else { return "–" }
    return fixed(value)
  }

  /// A change with its sign: +1.2, −0.4, 0.0.
  public static func signed(_ value: Double?) -> String {
    guard let value, value.isFinite else { return "–" }
    if abs(value) < 0.05 { return "0.0" }
    return (value > 0 ? "+" : "−") + fixed(abs(value))
  }

  /// A place among others: 1st, 12th, 23rd.
  public static func place(_ rank: Int) -> String {
    let teen = (11...13).contains(rank % 100)
    return "\(rank)" + (teen ? "th" : rank % 10 == 1 ? "st" : rank % 10 == 2 ? "nd" : rank % 10 == 3 ? "rd" : "th")
  }

  /// What was projected in the weeks that had a projection, on average.
  public static func usual(_ weeks: [WeekValue]) -> Double? {
    let projected = weeks.compactMap(\.projected)
    return projected.isEmpty ? nil : projected.reduce(0, +) / Double(projected.count)
  }

  private static func fixed(_ value: Double) -> String {
    String(format: "%.1f", locale: Locale(identifier: "en_US_POSIX"), value)
  }
}

/// One week's number in a chart.
public struct WeekValue: Identifiable, Hashable, Sendable {
  public let week: Int
  public let value: Double
  /// What was projected, when there was a projection.
  public let projected: Double?

  public var id: Int { week }

  public init(week: Int, value: Double, projected: Double? = nil) {
    self.week = week
    self.value = value
    self.projected = projected
  }
}

public enum Initials {
  /// The first letters of a name's first `count` words, past any quotes. A sign on its own, as in "Quill & Sons", isn't one,
  /// unless the name is nothing but signs.
  public static func of(_ name: String, count: Int = 2) -> String {
    let letters = name.split(whereSeparator: \.isWhitespace).compactMap { $0.first { !($0.isPunctuation || $0.isASCII && $0.isSymbol) } }.prefix(count).map { String($0).uppercased() }.joined()
    return letters.isEmpty ? name.first { !$0.isWhitespace }.map(String.init) ?? "" : letters
  }
}
