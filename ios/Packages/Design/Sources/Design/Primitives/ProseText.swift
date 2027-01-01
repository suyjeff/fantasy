import SwiftUI

/// Words with figures set among them: figures in the mono, and in a tone when they're better or worse.
public struct ProseText: View {
  public enum Part: Hashable, Sendable {
    case words(String)
    case figure(String, Tone = .neutral)
  }

  private let parts: [Part]
  @Environment(\.theme) private var theme
  @Environment(\.ground) private var ground
  @Environment(\.legibilityWeight) private var legibility

  public init(_ parts: [Part]) {
    self.parts = parts
  }

  public var body: some View {
    Text(set)
      .fixedSize(horizontal: false, vertical: true)
      .accessibilityLabel(spoken)
  }

  private var set: AttributedString {
    var all = AttributedString()
    for part in parts {
      switch part {
      case .words(let text):
        var run = AttributedString(text)
        run.font = Font.role(.detail, bold: legibility == .bold)
        run.foregroundColor = Ink.detail.color(in: theme, on: ground)
        all.append(run)
      case .figure(let text, let tone):
        var run = AttributedString(text)
        run.font = Font.role(.smallFigure, bold: legibility == .bold)
        run.foregroundColor = (tone.ink ?? .words).color(in: theme, on: ground)
        all.append(run)
      }
    }
    return all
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
