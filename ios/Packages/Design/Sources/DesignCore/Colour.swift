import Foundation

/// A colour in sRGB, from 0 to 1, with the arithmetic the themes are worked out by.
public struct RGB: Hashable, Sendable {
  public var r: Double
  public var g: Double
  public var b: Double

  public init(_ r: Double, _ g: Double, _ b: Double) { (self.r, self.g, self.b) = (r, g, b) }
  /// As hex: 0x6A3BF5.
  public init(_ hex: UInt32) { self.init(Double(hex >> 16 & 0xFF) / 255, Double(hex >> 8 & 0xFF) / 255, Double(hex & 0xFF) / 255) }

  public static let white = RGB(1, 1, 1)
  public static let black = RGB(0, 0, 0)

  /// This one laid over another, at a share of its strength.
  public func over(_ other: RGB, _ share: Double) -> RGB {
    func mix(_ a: Double, _ b: Double) -> Double { a * share + b * (1 - share) }
    return RGB(mix(r, other.r), mix(g, other.g), mix(b, other.b))
  }

  public var luminance: Double { 0.2126 * Self.linear(r) + 0.7152 * Self.linear(g) + 0.0722 * Self.linear(b) }

  /// WCAG's ratio, from 1 to 21.
  public func contrast(with other: RGB) -> Double {
    let (a, b) = (luminance, other.luminance)
    return (max(a, b) + 0.05) / (min(a, b) + 0.05)
  }

  /// Moved toward another a step at a time until it passes: the first that does, or the other itself.
  func moved(toward other: RGB, until passes: (RGB) -> Bool) -> RGB {
    for step in 0...100 {
      let color = over(other, 1 - Double(step) / 100)
      if passes(color) { return color }
    }
    return other
  }

  /// The same hue, at least as light as `lightness` in OKLCH. One with no room for its colour up there loses some of it.
  public func lifted(to lightness: Double) -> RGB {
    let (r, g, b) = (Self.linear(r), Self.linear(g), Self.linear(b))
    let l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
    let m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
    let s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
    if 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s >= lightness { return self }
    let a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
    let c = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
    for step in 0...50 {
      let share = 1 - Double(step) / 50
      if let color = Self.oklab(lightness, a * share, c * share) { return color }
    }
    return self
  }

  /// Nil for one no screen can show.
  static func oklab(_ lightness: Double, _ a: Double, _ b: Double) -> RGB? {
    let l = pow(lightness + 0.3963377774 * a + 0.2158037573 * b, 3)
    let m = pow(lightness - 0.1055613458 * a - 0.0638541728 * b, 3)
    let s = pow(lightness - 0.0894841775 * a - 1.291485548 * b, 3)
    let parts = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ]
    guard parts.allSatisfy({ $0 > -0.001 && $0 < 1.001 }) else { return nil }
    let sent = parts.map { part in
      let part = min(1, max(0, part))
      return part <= 0.0031308 ? 12.92 * part : 1.055 * pow(part, 1 / 2.4) - 0.055
    }
    return RGB(sent[0], sent[1], sent[2])
  }

  /// A colour by its lightness, strength and hue in degrees, as strong as a screen can show it.
  public static func oklch(_ lightness: Double, _ chroma: Double, _ hue: Double) -> RGB {
    let angle = hue * .pi / 180
    for step in 0...50 {
      let c = chroma * (1 - Double(step) / 50)
      if let color = oklab(lightness, c * cos(angle), c * sin(angle)) { return color }
    }
    return RGB(lightness, lightness, lightness)
  }

  private static func linear(_ v: Double) -> Double { v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4) }
}

/// What a screen is seen in: light or dark, and with or without Increase Contrast.
public struct Look: Hashable, Sendable, CaseIterable {
  public var isDark: Bool
  public var isHigh: Bool
  public init(dark: Bool, high: Bool) { (isDark, isHigh) = (dark, high) }

  public static let allCases = [Look(dark: false, high: false), Look(dark: true, high: false), Look(dark: false, high: true), Look(dark: true, high: true)]
}
