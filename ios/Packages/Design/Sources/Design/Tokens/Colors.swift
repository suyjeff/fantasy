import SwiftUI

/// What something is drawn on, which decides how an ink is written there.
public enum Ground: Sendable {
  case page, panel, box
  /// Your side's colour, and that of the team against you.
  case hero, rival

  /// One of the two sides' colours, where a tone would not read.
  public var isFilled: Bool { self == .hero || self == .rival }
}

/// An ink is written and filled with as it is: its theme, the look and what it is drawn on come from where it is drawn.
extension Ink: ShapeStyle {
  public func resolve(in environment: EnvironmentValues) -> Color {
    color(in: environment.theme, Look(dark: environment.colorScheme == .dark, high: environment.colorSchemeContrast == .increased), on: environment.ground)
  }

  func color(in theme: Theme, _ look: Look, on ground: Ground = .page) -> Color {
    guard ground.isFilled else { return theme.color(self, in: look).color }
    let isRival = ground == .rival
    let ink: Ink = switch self {
    // One colour reads there in every theme. A sign or a word carries what a tone would.
    case .words, .accent, .up, .down, .warn, .insight, .gain, .loss, .onHero, .onRival: isRival ? .onRival : .onHero
    case .detail, .faint, .heroDetail, .rivalDetail: isRival ? .rivalDetail : .heroDetail
    case .page, .panel, .box, .accentFill, .heroBox, .rivalBox: isRival ? .rivalBox : .heroBox
    default: self
    }
    return theme.color(ink, in: look).color
  }

  /// For the few places that take a colour and no style, the system's bars among them.
  public func color(in theme: Theme) -> Color {
    Color(uiColor: UIColor { traits in
      UIColor(color(in: theme, Look(dark: traits.userInterfaceStyle == .dark, high: traits.accessibilityContrast == .high)))
    })
  }
}

extension RGB {
  public var color: Color { Color(.sRGB, red: r, green: g, blue: b, opacity: 1) }
}

/// What is behind, for a ring that sets one picture off another.
public struct Behind: ShapeStyle {
  public init() {}

  public func resolve(in environment: EnvironmentValues) -> Color {
    let ink: Ink = switch environment.ground {
    case .page: .page
    case .panel: .panel
    case .box: .box
    case .hero: .hero
    case .rival: .rival
    }
    return ink.color(in: environment.theme, Look(dark: environment.colorScheme == .dark, high: environment.colorSchemeContrast == .increased))
  }
}

private struct ThemeKey: EnvironmentKey { static let defaultValue = Theme.standard }
private struct GroundKey: EnvironmentKey { static let defaultValue = Ground.page }

extension EnvironmentValues {
  public var theme: Theme {
    get { self[ThemeKey.self] }
    set { self[ThemeKey.self] = newValue }
  }
  public var ground: Ground {
    get { self[GroundKey.self] }
    set { self[GroundKey.self] = newValue }
  }
}

extension View {
  /// Sets the theme for everything inside, the system's controls included.
  public func themed(_ theme: Theme) -> some View { environment(\.theme, theme).tint(Ink.accent.color(in: theme)) }

  /// Fills a shape behind, and tells what is inside that it is there. With Increase Contrast a card or a box has an edge too.
  public func ground<S: InsettableShape>(_ ground: Ground, in shape: S) -> some View { modifier(Grounded(ground: ground, shape: shape)) }

  /// Colours words by what they mean. The words have to carry it too: a sign, or the word itself.
  public func toned(_ tone: Tone, neutral: Ink = .words) -> some View { foregroundStyle(tone.ink ?? neutral) }
}

private struct Grounded<S: InsettableShape>: ViewModifier {
  let ground: Ground
  let shape: S
  @Environment(\.colorSchemeContrast) private var contrast
  @Environment(\.ground) private var under

  func body(content: Content) -> some View {
    content
      .foregroundStyle(Ink.words)
      // A box on a side's colour is a lighter shade of it, and is written on as it is.
      .environment(\.ground, ground == .box && under.isFilled ? under : ground)
      .background { shape.fill(ink) }
      .overlay { if contrast == .increased, ground != .page { shape.strokeBorder(Ink.words.opacity(0.5), lineWidth: 1).allowsHitTesting(false) } }
  }

  private var ink: Ink {
    switch ground {
    case .page: .page
    case .panel: .panel
    case .box: .box
    case .hero: .hero
    case .rival: .rival
    }
  }
}
