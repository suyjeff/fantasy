import SwiftUI

/// A word that says how something stands. The word says it, an icon says it again, and the colour repeats both.
public struct Pill: View {
  private let text: String
  private let tone: Tone
  private let icon: Icon?
  private let opens: Bool
  @Environment(\.colorSchemeContrast) private var contrast
  @ScaledMetric(relativeTo: .footnote) private var height = 24.0

  /// `opens` draws the arrow of a menu.
  public init(_ text: String, tone: Tone = .neutral, icon: Icon? = nil, opens: Bool = false) {
    self.text = text
    self.tone = tone
    self.icon = icon
    self.opens = opens
  }

  /// How likely somebody is to say yes.
  public init(odds text: String, _ tone: Tone) {
    let icon: Icon = switch tone {
    case .pos: .check
    case .neg: .close
    case .neutral, .warn, .accent: .unsure
    }
    self.init(text, tone: tone == .pos || tone == .neg ? tone : .warn, icon: icon)
  }

  public var body: some View {
    let ink = tone.ink ?? .words
    HStack(spacing: 4) {
      if let icon { IconImage(icon, size: 14, relativeTo: .footnote) }
      Text(text).lineLimit(1)
      if opens { IconImage(.down, size: 13, relativeTo: .footnote) }
    }
    .textRole(.pill)
    .foregroundStyle(ink)
    .padding(.horizontal, 9)
    .frame(minHeight: height)
    .background { Capsule().fill(ink.opacity(contrast == .increased ? 0 : tone == .neutral ? 0.09 : Wash.pill)) }
    .overlay { if contrast == .increased { Capsule().strokeBorder(ink, lineWidth: 1) } }
    .fixedSize()
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(text)
    .accessibilityAddTraits(.isStaticText)
  }
}
