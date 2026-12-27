import SwiftUI

extension Color {
  public nonisolated static func ink(_ ink: Ink) -> Color { Color(ink.rawValue, bundle: .module) }

  /// The page, and the sections on it.
  public static let page = ink(.page)
  public static let panel = ink(.panel)
  /// Behind the words of a button or a filter.
  public static let fill = ink(.fill)
  /// A figure's own box on a section: the page showing through, since a lighter one leaves tinted words under 4.5:1 in dark.
  public static let tile = page
}

extension EnvironmentValues {
  @Entry public var designAccent: Accent = .violet
}

extension View {
  /// Sets the accent for everything inside, the system's controls included.
  public func accent(_ accent: Accent) -> some View {
    environment(\.designAccent, accent).tint(Color.ink(accent.ink))
  }

  /// Colours words by what they mean. The words have to carry it too: a sign, or the word itself.
  public func toned(_ tone: Tone, neutral: Color = .primary) -> some View {
    modifier(Toned(tone: tone, neutral: neutral))
  }

  /// A box of its own on a section, for a figure that stands out from the rows around it. A chosen one has the accent round it.
  public func tiled(chosen: Bool = false) -> some View { modifier(Tiled(chosen: chosen)) }

  /// A row that stands out from the others in its list, by what it means.
  public func marked(_ tone: Tone?) -> some View {
    background { if let tone { Color.clear.washed(tone, radius: 0) } }
  }

  /// A wash of a tone's colour behind a tag or a note, or an outline with Increase Contrast.
  func washed(_ tone: Tone, radius: CGFloat) -> some View {
    modifier(Washed(tone: tone, radius: radius))
  }
}

private struct Tiled: ViewModifier {
  let chosen: Bool
  @Environment(\.designAccent) private var accent
  @Environment(\.colorSchemeContrast) private var contrast
  @Environment(\.onHero) private var onHero

  func body(content: Content) -> some View {
    let shape = RoundedRectangle(cornerRadius: Card.inner, style: .continuous)
    content
      .padding(12)
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      .background(shape.fill(onHero ? Color.black.opacity(0.22) : Color.tile))
      .overlay(shape.strokeBorder(Color.primary.opacity(0.5), lineWidth: contrast == .increased ? 1 : 0))
      .overlay(shape.strokeBorder(Color.ink(accent.ink), lineWidth: chosen ? 2 : 0))
  }
}

private struct Toned: ViewModifier {
  let tone: Tone
  let neutral: Color
  @Environment(\.designAccent) private var accent

  func body(content: Content) -> some View {
    content.foregroundStyle(tone.color(accent, neutral: neutral))
  }
}

private struct Washed: ViewModifier {
  let tone: Tone
  let radius: CGFloat
  @Environment(\.designAccent) private var accent
  @Environment(\.colorSchemeContrast) private var contrast

  func body(content: Content) -> some View {
    let color = tone.color(accent, neutral: .ink(.detail))
    let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
    content
      .background(shape.fill(color.opacity(contrast == .increased ? 0 : Wash.opacity)))
      .overlay(shape.strokeBorder(color, lineWidth: contrast == .increased ? 1 : 0))
  }
}

extension Tone {
  func color(_ accent: Accent, neutral: Color = .primary) -> Color {
    if self == .accent { return .ink(accent.ink) }
    return ink.map { Color.ink($0) } ?? neutral
  }
}
