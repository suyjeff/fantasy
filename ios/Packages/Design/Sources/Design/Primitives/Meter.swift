import SwiftUI

/// A bar filled to a share of its track. Give it a label when nothing beside it says the figure, or VoiceOver skips it.
public struct Meter: View {
  private let share: Double
  private let tone: Tone
  private let label: String?
  @ScaledMetric(relativeTo: .body) private var height = 6.0

  public init(_ value: Double, of max: Double, tone: Tone = .accent, label: String? = nil) {
    share = MeterMath.share(value, of: max)
    self.tone = tone
    self.label = label
  }

  public var body: some View {
    Bar(start: 0, length: share, tone: tone)
      .frame(height: height)
      .motion(.settle, value: share)
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(label ?? "")
      .accessibilityValue("\(Int((share * 100).rounded())) percent")
      .accessibilityAddTraits(.isImage)
      .accessibilityHidden(label == nil)
  }
}

/// A bar that grows either way from a tick in the middle, for a value from -1 to 1 whose middle means something.
public struct CenterMeter: View {
  private let value: Double
  @ScaledMetric(relativeTo: .body) private var height = 6.0

  public init(_ value: Double) {
    self.value = value
  }

  public var body: some View {
    let part = MeterMath.center(value)
    Bar(start: part.start, length: part.length, tone: value >= 0 ? .accent : .neg)
      .frame(height: height)
      .overlay { Rectangle().fill(Color.ink(.detail)).frame(width: 1, height: height + 6) }
      .padding(.vertical, 3)
      .motion(.settle, value: value)
      .accessibilityHidden(true)
  }
}

/// Two sides' chances as one bar: the first in the accent, the other in grey. The figures stand beside it.
public struct WinBar: View {
  private let chance: Double?
  private let label: String
  @ScaledMetric(relativeTo: .body) private var height = 8.0
  @Environment(\.designAccent) private var accent

  /// `first` and `second` are the sides' names, with their odds as shown.
  public init(_ chance: Double?, first: (name: String, odds: String), second: (name: String, odds: String)) {
    self.chance = chance
    label = "Win odds, \(first.name) \(Spoken.figure(first.odds)), \(second.name) \(Spoken.figure(second.odds))"
  }

  public var body: some View {
    GeometryReader { space in
      let sides = MeterMath.sides(chance ?? 0, length: space.size.width, gap: 2, thickness: height)
      HStack(spacing: 0) {
        Capsule().fill(Color.ink(accent.ink)).frame(width: sides.first)
        Spacer(minLength: 0)
        Capsule().fill(Color.ink(.detail).opacity(0.4)).frame(width: sides.second)
      }
    }
    .frame(height: height)
    .motion(.settle, value: chance)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(chance == nil ? "No win odds yet" : label)
    .accessibilityAddTraits(.isImage)
  }
}

/// A chance someone says yes, as its band's word in the band's colour. The word carries it without the colour.
public struct OddsWord: View {
  private let word: String
  private let tone: OddsTone

  public init(_ word: String, _ tone: OddsTone) {
    self.word = word
    self.tone = tone
  }

  public var body: some View {
    Text(word).textRole(.rowDetail).foregroundStyle(Color.ink(tone.ink))
  }
}

/// Where in its band a chance sits, for an index from 0 to 100. The word beside it says it, so VoiceOver skips this.
public struct OddsMeter: View {
  private let index: Double
  private let tone: OddsTone
  @ScaledMetric(relativeTo: .footnote) private var height = 5.0

  public init(_ index: Double, _ tone: OddsTone) {
    self.index = index
    self.tone = tone
  }

  public var body: some View {
    Track(start: 0, length: MeterMath.odds(index), color: .ink(tone.ink))
      .frame(height: height)
      .motion(.settle, value: index)
      .accessibilityHidden(true)
  }
}

private struct Bar: View {
  let start: Double
  let length: Double
  let tone: Tone
  @Environment(\.designAccent) private var accent

  var body: some View {
    Track(start: start, length: length, color: tone.color(accent, neutral: .ink(.detail)))
  }
}

private struct Track: View {
  let start: Double
  let length: Double
  let color: Color

  var body: some View {
    GeometryReader { space in
      ZStack(alignment: .leading) {
        Capsule().fill(color.opacity(0.18))
        Capsule().fill(color).frame(width: space.size.width * length).offset(x: space.size.width * start)
      }
    }
  }
}
