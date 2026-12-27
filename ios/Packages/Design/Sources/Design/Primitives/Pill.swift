import SwiftUI

/// A word or two that say how something stands, the same everywhere: the word says it, an icon says it again, and the colour
/// repeats both. On a hero there is one colour for all of them, and the icon tells them apart.
public struct Pill: View {
  private let text: String
  private let tone: Tone
  private let icon: Icon?
  private let opens: Bool
  @Environment(\.colorSchemeContrast) private var contrast
  @Environment(\.ground) private var ground
  @ScaledMetric(relativeTo: .footnote) private var height = 28.0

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
      if let icon { IconImage(icon, size: 16, relativeTo: .footnote) }
      Text(text).lineLimit(1)
      if opens { IconImage(.down, size: 13, relativeTo: .footnote) }
    }
    .textRole(.label)
    .foregroundStyle(ink)
    .padding(.leading, icon == nil ? 11 : 8).padding(.trailing, 11)
    .frame(minHeight: height)
    .background {
      if contrast != .increased { Capsule().fill(ground == .hero ? AnyShapeStyle(Ink.heroBox) : AnyShapeStyle(ink.opacity(tone == .neutral ? 0.09 : Wash.pill))) }
    }
    .overlay { if contrast == .increased { Capsule().strokeBorder(ink, lineWidth: 1) } }
    .fixedSize()
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(text)
    .accessibilityAddTraits(.isStaticText)
  }
}

/// A figure on its own colour, where up or down is what it is there for.
public struct WashedFigure: View {
  private let text: String
  private let tone: Tone

  public init(_ text: String, tone: Tone) { (self.text, self.tone) = (text, tone) }

  public var body: some View {
    Text(text).textRole(.large).toned(tone).contentTransition(.numericText()).lineLimit(1).minimumScaleFactor(0.7)
      .padding(.horizontal, 10).padding(.vertical, 1)
      .background(tone == .neutral ? AnyShapeStyle(Ink.words.opacity(0.07)) : tone.wash, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
  }
}

/// Whose he is: a fantasy team's picture and name, where its page opens.
public struct TeamPill: View {
  private let name: String
  private let id: String
  private let picture: URL?
  @ScaledMetric(relativeTo: .footnote) private var height = 32.0

  public init(_ name: String, id: String, picture: URL?) { (self.name, self.id, self.picture) = (name, id, picture) }

  public var body: some View {
    HStack(spacing: 7) {
      CrestPicture(picture, name: name, id: id, size: 20)
      Text(name).textRole(.label).lineLimit(1)
      IconImage(.forward, size: 14, relativeTo: .footnote).padding(.leading, -3)
    }
    .padding(.leading, 7).padding(.trailing, 9)
    .frame(minHeight: height)
    .ground(.box, in: Capsule())
  }
}

/// What is left to bid with: money, in the colour of coins.
public struct MoneyPill: View {
  private let text: String
  private let said: String
  @ScaledMetric(relativeTo: .body) private var height = 40.0

  /// `said` names it for VoiceOver.
  public init(_ text: String, said: String) { (self.text, self.said) = (text, said) }

  public var body: some View {
    HStack(spacing: 7) {
      IconImage(.coin, size: 22)
      Text(text).textRole(.figure)
    }
    .foregroundStyle(Ink.caution)
    .padding(.leading, 9).padding(.trailing, 14)
    .frame(minHeight: height)
    .background(Ink.cautionFill, in: Capsule())
    .fixedSize()
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(said)
    .accessibilityAddTraits(.isStaticText)
  }
}

/// A lineup's slot, in its position's colour.
public struct SlotPill: View {
  private let slot: String
  private let position: String
  @Environment(\.colorScheme) private var scheme
  @ScaledMetric(relativeTo: .footnote) private var scale = 1.0

  /// `slot` is what it says: "FLX".
  public init(_ slot: String, position: String) { (self.slot, self.position) = (slot, position) }

  public var body: some View {
    let color = PositionColor.of(position, dark: scheme == .dark)
    Text(slot).textRole(.label).lineLimit(1).fixedSize()
      .foregroundStyle(color.map { AnyShapeStyle($0.words.color) } ?? AnyShapeStyle(Ink.words))
      .frame(width: 42 * scale, height: 22 * scale)
      .background(color.map { AnyShapeStyle($0.fill.color) } ?? AnyShapeStyle(Ink.words.opacity(0.09)), in: Capsule())
      .accessibilityHidden(true)
  }
}
