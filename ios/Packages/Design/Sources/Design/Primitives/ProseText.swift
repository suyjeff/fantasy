import SwiftUI

/// Words with figures set among them: figures in the mono, and in a tone when they're better or worse.
public struct ProseText: View {
  public enum Part: Hashable, Sendable {
    case words(String)
    case figure(String, Tone = .neutral)
  }

  private let parts: [Part]
  private let said: String?
  @Environment(\.legibilityWeight) private var legibility
  @Environment(\.designAccent) private var accent

  /// `spoken` replaces what VoiceOver would read when the words are short for something ("proj").
  public init(_ parts: [Part], spoken: String? = nil) {
    self.parts = parts
    said = spoken
  }

  public var body: some View {
    Text(written)
      .fixedSize(horizontal: false, vertical: true)
      .accessibilityLabel(said ?? spoken)
  }

  private var written: AttributedString {
    var all = AttributedString()
    for part in parts {
      switch part {
      case .words(let text):
        var run = AttributedString(text)
        run.font = Font.role(.rowDetail, bold: legibility == .bold)
        run.foregroundColor = Color.ink(.detail)
        all.append(run)
      case .figure(let text, let tone):
        var run = AttributedString(text)
        run.font = Font.role(.detailFigure, bold: legibility == .bold)
        run.foregroundColor = tone.color(accent)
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

