import SwiftUI

/// A short tagged fact: a status, a rank, a count. The words say it, and the tone repeats it.
public struct Tag: View {
  private let text: String
  private let tone: Tone
  private let symbol: String?
  private let spoken: String

  public init(_ text: String, tone: Tone = .neutral, symbol: String? = nil, spoken: String? = nil) {
    self.text = text
    self.tone = tone
    self.symbol = symbol
    self.spoken = spoken ?? text
  }

  public var body: some View {
    HStack(spacing: 3) {
      if let symbol { Image(systemName: symbol).imageScale(.small) }
      Text(text)
    }
    .textRole(.tag)
    .toned(tone, neutral: .ink(.detail))
    .padding(.horizontal, 6)
    .padding(.vertical, 2)
    .washed(tone, radius: 5)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(spoken)
    .accessibilityAddTraits(.isStaticText)
  }
}

/// A player's position. The tint is the position's, the letters stay plain.
public struct PosTag: View {
  private let position: String
  @ScaledMetric(relativeTo: .caption2) private var width = 32.0
  @Environment(\.colorSchemeContrast) private var contrast

  public init(_ position: String) {
    self.position = position.uppercased()
  }

  public var body: some View {
    Text(position)
      .textRole(.tag)
      .foregroundStyle(Color.primary)
      .padding(.vertical, 2)
      .frame(minWidth: width)
      .background(shape.fill(tint.opacity(Wash.position)))
      .overlay(shape.strokeBorder(contrast == .increased ? Color.primary : tint.opacity(0.5), lineWidth: 1))
      .accessibilityLabel(Spoken.position(position))
  }

  private var shape: RoundedRectangle { RoundedRectangle(cornerRadius: 5, style: .continuous) }

  private var tint: Color {
    switch position {
    case "QB": .ink(.positionQB)
    case "RB": .ink(.positionRB)
    case "WR": .ink(.positionWR)
    case "TE": .ink(.positionTE)
    case "DEF", "DST": .ink(.positionDEF)
    default: .ink(.detail)
    }
  }
}
