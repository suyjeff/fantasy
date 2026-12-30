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

/// Where the finger is that opened a menu by holding what it hangs from, until it lifts: on the screen, down from its top.
public struct HeldFinger: Equatable, Sendable {
  public var y: CGFloat
  /// It has left where it came down, so that lifting it picks what it is on.
  public var hasMoved: Bool
  public var isUp = false
}

/// The weeks so far, how each went beside it, on glass over the page: the one that is on first, and the oldest last. The finger that
/// held the title slides down it, a highlight under it all the way, and picks by lifting. A tap picks as well.
public struct WeekMenu: View {
  private let label: String
  private let stops: [WeekStop]
  @Binding private var selection: Int?
  private let finger: HeldFinger?
  /// As tall as it may be.
  private let room: CGFloat
  private let close: () -> Void
  /// Where its rows begin, on the screen.
  @State private var top: CGFloat?
  @Environment(\.dynamicTypeSize) private var size
  @Environment(\.accessibilityReduceMotion) private var reduce
  @Environment(\.colorSchemeContrast) private var contrast
  @Environment(\.theme) private var theme

  /// `label` names the choice for VoiceOver. `close` is called once one is picked.
  public init(_ label: String, _ stops: [WeekStop], selection: Binding<Int?>, finger: HeldFinger? = nil, room: CGFloat, close: @escaping () -> Void) {
    self.label = label
    self.stops = stops
    _selection = selection
    self.finger = finger
    self.room = room
    self.close = close
  }

  public var body: some View {
    let shape = RoundedRectangle(cornerRadius: 28, style: .continuous)
    let row = slides ? Self.row(for: stops.count, in: room) : nil
    Group {
      if let row { rows(row) } else { ScrollView { rows(nil) }.frame(maxHeight: room) }
    }
    .padding(Self.inset)
    .frame(maxWidth: size.isAccessibilitySize ? 346 : 196)
    // The page shows through less than it does under a button, since these are words to read.
    .glassEffect(.regular.tint(Ink.panel.color(in: theme).opacity(0.55)), in: shape)
    .overlay { if contrast == .increased { shape.strokeBorder(Ink.words, lineWidth: 1) } }
    .feels(.tick, under)
    .onChange(of: finger) { _, now in
      guard let now, now.isUp, now.hasMoved, let at = index(now.y) else { return }
      pick(stops[at])
    }
    .accessibilityElement(children: .contain)
    .accessibilityLabel(label)
  }

  static let inset: CGFloat = 6
  /// As many as there are fit without scrolling, which a finger that is sliding down them couldn't do.
  static func row(for count: Int, in room: CGFloat) -> CGFloat { min(44, max(26, (room - inset * 2) / CGFloat(max(1, count)))) }
  private var slides: Bool { !size.isAccessibilitySize }

  private func rows(_ height: CGFloat?) -> some View {
    VStack(spacing: 0) {
      ForEach(stops, id: \.self) { stop in
        Button { pick(stop) } label: {
          HStack(spacing: 12) {
            Text(stop.name).textRole(.title).frame(maxWidth: .infinity, alignment: .leading)
            if let mark = stop.mark { Text(mark).textRole(.title).toned(stop.tone, neutral: .detail) }
          }
          .lineLimit(1)
          .padding(.horizontal, 16)
          .frame(minHeight: height ?? 60, maxHeight: height)
          .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(stop.spoken)
        .accessibilityAddTraits(stop.week == selection ? .isSelected : [])
        .accessibilityIdentifier("week \(stop.week.map(String.init) ?? "now")")
      }
    }
    .foregroundStyle(Ink.words)
    .background(alignment: .top) {
      if let height {
        RoundedRectangle(cornerRadius: min(22, height / 2), style: .continuous).fill(Ink.words.opacity(0.1))
          .overlay { if contrast == .increased { RoundedRectangle(cornerRadius: min(22, height / 2), style: .continuous).strokeBorder(Ink.words, lineWidth: 1) } }
          .frame(height: height)
          .offset(y: highlight(height))
          .animation(reduce ? nil : .spring(duration: 0.16), value: highlight(height))
      }
    }
    .onGeometryChange(for: CGFloat.self) { $0.frame(in: .global).minY } action: { top = $0 }
  }

  private func pick(_ stop: WeekStop) {
    selection = stop.week
    close()
  }

  // ---------- Under the finger ----------

  /// With the finger, as far as the first and the last, and else on the one that is shown.
  private func highlight(_ height: CGFloat) -> CGFloat {
    if let finger, finger.hasMoved, let top, finger.y >= top { return min(max(0, finger.y - top - height / 2), height * CGFloat(stops.count - 1)) }
    return height * CGFloat(stops.firstIndex { $0.week == selection } ?? 0)
  }
  /// Nil over the first, back at the title, where lifting it picks none.
  private func index(_ y: CGFloat) -> Int? {
    guard slides, let top, y >= top else { return nil }
    return min(stops.count - 1, Int((y - top) / Self.row(for: stops.count, in: room)))
  }
  private var under: Int? { finger.flatMap { $0.hasMoved ? index($0.y) : nil } }
}

extension View {
  /// Held, it opens a menu that the same finger then slides down. A tap opens it and leaves it open, or closes it.
  public func holds(open: Binding<Bool>, finger: Binding<HeldFinger?>) -> some View { modifier(Held(isOpen: open, finger: finger)) }
}

private struct Held: ViewModifier {
  @Binding var isOpen: Bool
  @Binding var finger: HeldFinger?

  func body(content: Content) -> some View {
    content
      .contentShape(Rectangle())
      .onTapGesture { isOpen.toggle() }
      .gesture(
        LongPressGesture(minimumDuration: 0.2).sequenced(before: DragGesture(minimumDistance: 0, coordinateSpace: .global))
          .onChanged { value in
            guard case .second(true, let drag) = value else { return }
            if !isOpen { isOpen = true }
            if let drag { finger = Self.at(drag) }
          }
          .onEnded { value in
            if case .second(true, let drag?) = value {
              var last = Self.at(drag)
              last.isUp = true
              finger = last
            }
          }
      )
      .onChange(of: isOpen) { _, now in if !now { finger = nil } }
      .feels(.tap, isOpen)
  }

  private static func at(_ drag: DragGesture.Value) -> HeldFinger { HeldFinger(y: drag.location.y, hasMoved: hypot(drag.translation.width, drag.translation.height) > 8) }
}
