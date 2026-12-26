import Foundation

/// Where a meter's parts go, as shares of its length.
public enum MeterMath {
  /// How full, from 0 to 1. Nothing to measure against is empty.
  public static func share(_ value: Double, of max: Double) -> Double {
    guard max > 0, value.isFinite else { return 0 }
    return clamp(value / max, 0, 1)
  }

  /// An odds bar's share for an index from 0 to 100. A sliver always shows, so an empty bar never looks missing.
  public static func odds(_ index: Double) -> Double {
    clamp(index, 4, 100) / 100
  }

  /// A bar that grows either way from its middle, for a value from -1 to 1: where it starts, and how long it is.
  public static func center(_ value: Double) -> (start: Double, length: Double) {
    let v = value.isFinite ? clamp(value, -1, 1) : 0
    return v >= 0 ? (0.5, v / 2) : (0.5 + v / 2, -v / 2)
  }

  /// The two sides' lengths in a win bar `length` long with a gap between them. A side with any chance keeps a round dot of
  /// its colour, `thickness` long.
  public static func sides(_ first: Double, length: Double, gap: Double, thickness: Double) -> (first: Double, second: Double) {
    let share = first.isFinite ? clamp(first, 0, 1) : 0.5
    if share == 0 { return (0, length) }
    if share == 1 { return (length, 0) }
    let room = Swift.max(0, length - gap)
    let least = Swift.min(thickness, room / 2)
    let one = clamp(room * share, least, room - least)
    return (one, room - one)
  }

  private static func clamp(_ v: Double, _ low: Double, _ high: Double) -> Double {
    Swift.min(high, Swift.max(low, v))
  }
}

/// Which of a table's figures fit. A phone shows a name and two: the first column, which is what the table is about, and
/// one more that a menu swaps. With room for all of them it shows all, and at the accessibility sizes one.
public enum ColumnChoice {
  public static func visible(total: Int, chosen: Int, width: Double, name: Double, column: Double, stacked: Bool) -> [Int] {
    guard total > 0 else { return [] }
    let chosen = min(max(0, chosen), total - 1)
    if stacked { return [chosen] }
    if total <= 2 || width >= name + column * Double(total) { return Array(0..<total) }
    return [0, max(1, chosen)]
  }

  /// What the menu can put in the changing place, or nothing when every column already shows.
  public static func choices(total: Int, visible: [Int], stacked: Bool) -> [Int] {
    if visible.count == total { return [] }
    return Array((stacked ? 0 : 1)..<total)
  }
}

/// Where a line of facts joined by dots may break.
public enum Wrap {
  /// Between facts and not inside a short one: "1 car, 4 yd" goes to the next line whole. A long one still breaks, or large
  /// type would cut it off.
  public static func facts(_ line: String) -> String {
    line.components(separatedBy: " · ").map { $0.count <= 14 ? $0.replacingOccurrences(of: " ", with: "\u{A0}") : $0 }.joined(separator: " · ")
  }

  /// Each on its own line, where half a screen has no room for two.
  public static func stacked(_ line: String) -> String { line.replacingOccurrences(of: " · ", with: "\n") }
}

/// A grid's cells in rows, the last row short when they don't divide.
public func inRows<T>(_ items: [T], of size: Int) -> [[T]] {
  stride(from: 0, to: items.count, by: max(1, size)).map { Array(items[$0..<min($0 + max(1, size), items.count)]) }
}
