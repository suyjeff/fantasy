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
  /// The first letters of a name's first `count` words.
  public static func of(_ name: String, count: Int = 2) -> String {
    name.split(whereSeparator: \.isWhitespace).prefix(count).compactMap { $0.first.map { String($0).uppercased() } }.joined()
  }
}
