import SwiftUI

/// Words with figures set among them: figures in the mono, and in a tone when they're better or worse.
public struct ProseText: View {
  public enum Part: Hashable, Sendable {
    case words(String)
    case figure(String, Tone = .neutral)
  }

  private let parts: [Part]
  private let said: String?
  @Environment(\.theme) private var theme
  @Environment(\.ground) private var ground
  @Environment(\.legibilityWeight) private var legibility

  /// `spoken` replaces what VoiceOver would read when the words are short for something ("proj").
  public init(_ parts: [Part], spoken: String? = nil) {
    self.parts = parts
    said = spoken
  }

  public var body: some View {
    Text(set)
      .fixedSize(horizontal: false, vertical: true)
      .accessibilityLabel(said ?? spoken)
  }

  private var set: AttributedString {
    var all = AttributedString()
    for part in parts {
      switch part {
      case .words(let text):
        var run = AttributedString(text)
        run.font = Font.role(.detail, bold: legibility == .bold)
        run.foregroundColor = written(.detail)
        all.append(run)
      case .figure(let text, let tone):
        var run = AttributedString(text)
        run.font = Font.role(.smallFigure, bold: legibility == .bold)
        run.foregroundColor = written(tone.ink ?? .words)
        all.append(run)
      }
    }
    return all
  }

  /// A run takes a colour and no style, so what it is drawn on is worked out here.
  private func written(_ ink: Ink) -> Color {
    if ground == .hero { return (ink == .detail ? Ink.heroDetail : .onHero).color(in: theme) }
    if ground == .rival { return (ink == .detail ? Ink.rivalDetail : .onRival).color(in: theme) }
    return ink.color(in: theme)
  }

  private var spoken: String {
    parts.map { part in
      switch part {
      case .words(let text): text
      case .figure(let text, _): Spoken.figure(text)
      }
    }.joined()
  }
}
