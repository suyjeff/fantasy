import SwiftUI

/// A week to look at.
public struct WeekStop: Hashable, Sendable {
  /// Nil for the one that is on.
  public var week: Int?
  public var name: String
  /// How it went, by a letter.
  public var mark: String?
  public var tone: Tone
  public var spoken: String

  public init(_ week: Int?, name: String, mark: String?, tone: Tone = .neutral, spoken: String) {
    (self.week, self.name, self.mark, self.tone, self.spoken) = (week, name, mark, tone, spoken)
  }
}

/// The weeks so far, each over how it went, to go back to one. The latest are in sight and the rest a swipe away.
public struct WeekStrip: View {
  private let label: String
  private let stops: [WeekStop]
  @Binding private var selection: Int?
  @Namespace private var space
  @Environment(\.dynamicTypeSize) private var size
  @Environment(\.colorSchemeContrast) private var contrast

  /// `label` names the choice for VoiceOver.
  public init(_ label: String, _ stops: [WeekStop], selection: Binding<Int?>) {
    self.label = label
    self.stops = stops
    _selection = selection
  }

  public var body: some View {
    Group {
      if size.isAccessibilitySize {
        Segments(label, selection: $selection, options: stops.reversed().map { (value: $0.week, title: $0.spoken) })
      } else {
        ScrollView(.horizontal) { row }
          .scrollIndicators(.hidden)
          .defaultScrollAnchor(.trailing)
          .clipShape(shape)
          .glassEffect(.regular, in: shape)
          .feels(.tick, selection)
      }
    }
    .foregroundStyle(Ink.words)
  }

  private var shape: RoundedRectangle { RoundedRectangle(cornerRadius: 26, style: .continuous) }

  private var row: some View {
    HStack(spacing: 0) {
      ForEach(stops, id: \.self) { stop in
        Button { selection = stop.week } label: { cell(stop) }
          .buttonStyle(.plain)
          .accessibilityLabel(stop.spoken)
          .accessibilityAddTraits(stop.week == selection ? .isSelected : [])
          .accessibilityIdentifier("week \(stop.week.map(String.init) ?? "now")")
      }
    }
    .padding(4)
    .motion(.move, value: selection)
    .accessibilityElement(children: .contain)
    .accessibilityLabel(label)
  }

  private func cell(_ stop: WeekStop) -> some View {
    VStack(spacing: 0) {
      Text(stop.name).textRole(.label)
      if let mark = stop.mark { Text(mark).textRole(.smallFigure).toned(stop.tone) }
    }
    .lineLimit(1)
    .padding(.horizontal, 8)
    .frame(minWidth: 46, minHeight: 46)
    .background {
      if stop.week == selection {
        RoundedRectangle(cornerRadius: 22, style: .continuous).fill(Ink.words.opacity(0.1))
          .overlay { if contrast == .increased { RoundedRectangle(cornerRadius: 22, style: .continuous).strokeBorder(Ink.words, lineWidth: 1) } }
          .matchedGeometryEffect(id: "chosen", in: space)
      }
    }
    .contentShape(Rectangle())
  }
}
