import Accessibility
import SwiftUI
import UIKit

/// A bar for every week: points, each over a pale bar of what was projected for it, or changes, up or down from the middle. Where
/// the points went past the projection a cut across the bar shows where it was. Every bar is as wide as the next.
public struct WeekBars: View {
  private let title: String
  private let weeks: [WeekValue]
  private let signed: Bool
  private let picked: Binding<Int?>?
  @ScaledMetric(relativeTo: .caption2) private var height = 118.0
  @Environment(\.dynamicTypeSize) private var size

  /// A finger along the bars picks a week, which stays picked and dims the others.
  public init(_ title: String, _ weeks: [WeekValue], signed: Bool = false, picked: Binding<Int?>? = nil) {
    self.title = title
    self.weeks = weeks
    self.signed = signed
    self.picked = picked
  }

  public var body: some View {
    VStack(spacing: 4) {
      GeometryReader { space in
        let plot = Plot(weeks: weeks, size: space.size)
        ZStack(alignment: .topLeading) {
          ForEach(weeks.indices, id: \.self) { index in bar(index, plot) }
        }
        .contentShape(Rectangle())
        .gesture(SpatialTapGesture().onEnded { pick(at: $0.location.x, space.size.width) }, isEnabled: picked != nil)
        .gesture(SidewaysPan(isEnabled: picked != nil) { pick(at: $0, space.size.width) })
      }
      .frame(height: height)
      HStack(spacing: 0) {
        ForEach(weeks.indices, id: \.self) { index in
          Text(labelled(index) ? "\(weeks[index].week)" : " ")
            .textRole(.detail)
            .foregroundStyle(weeks[index].value == 0 ? Ink.detail : .words)
            .lineLimit(1).fixedSize().frame(maxWidth: .infinity)
        }
      }
    }
    .feels(.tick, picked?.wrappedValue)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Spoken.weeks(title, weeks, signed: signed))
    .accessibilityChartDescriptor(WeeksDescriptor(title: title, weeks: weeks, signed: signed))
  }

  @ViewBuilder private func bar(_ index: Int, _ plot: Plot) -> some View {
    let week = weeks[index]
    let chosen = picked?.wrappedValue
    let isDim = chosen != nil && chosen != week.week
    ZStack(alignment: .topLeading) {
      if !signed, let projected = week.projected, projected > 0 { block(plot.bar(index, projected), Ink.accent.opacity(0.2)) }
      if week.value != 0 {
        if signed { change(plot.bar(index, week.value), up: week.value > 0) } else { block(plot.bar(index, week.value), Ink.accent) }
        if !signed, let projected = week.projected, projected > 0, week.value > projected {
          let box = plot.bar(index, projected)
          Rectangle().fill(Behind()).frame(width: box.width, height: 2.5).offset(x: box.minX, y: box.minY - 1.25)
        }
      }
    }
    .opacity(isDim ? 0.4 : 1)
  }

  /// Away from zero, which is the gap between those that go up and those that go down: square there and round at its end.
  private func change(_ box: CGRect, up: Bool) -> some View {
    let height = max(4, box.height - 1.5), round = min(6, box.width / 3), square: CGFloat = 1.5
    let shape = UnevenRoundedRectangle(
      topLeadingRadius: up ? round : square, bottomLeadingRadius: up ? square : round, bottomTrailingRadius: up ? square : round, topTrailingRadius: up ? round : square, style: .continuous)
    return shape.fill(up ? Ink.up : .down).frame(width: box.width, height: height).offset(x: box.minX, y: up ? box.maxY - 1.5 - height : box.minY + 1.5)
  }

  private func block(_ box: CGRect, _ fill: some ShapeStyle) -> some View {
    RoundedRectangle(cornerRadius: min(6, box.width / 3), style: .continuous).fill(fill).frame(width: box.width, height: box.height).offset(x: box.minX, y: box.minY)
  }

  /// Every week, or every other where a long season would run them together, or only the ends at the largest sizes.
  private func labelled(_ index: Int) -> Bool {
    if size.isAccessibilitySize { return index == 0 || index == weeks.count - 1 }
    return weeks.count <= 13 || (weeks.count - 1 - index).isMultiple(of: 2)
  }

  private func pick(at x: CGFloat, _ width: CGFloat) {
    guard !weeks.isEmpty else { return }
    let index = Swift.min(weeks.count - 1, Swift.max(0, Int(x / (width + Plot.gap) * CGFloat(weeks.count))))
    if picked?.wrappedValue != weeks[index].week { picked?.wrappedValue = weeks[index].week }
  }
}

/// A drag along the chart. One that starts up or down is never taken, so the page scrolls from anywhere on it, which it doesn't
/// under a drag of SwiftUI's own.
private struct SidewaysPan: UIGestureRecognizerRepresentable {
  let isEnabled: Bool
  let moved: (CGFloat) -> Void

  func makeCoordinator(converter: CoordinateSpaceConverter) -> Judge { Judge() }
  func makeUIGestureRecognizer(context: Context) -> UIPanGestureRecognizer {
    let pan = UIPanGestureRecognizer()
    pan.delegate = context.coordinator
    pan.isEnabled = isEnabled
    return pan
  }
  func updateUIGestureRecognizer(_ pan: UIPanGestureRecognizer, context: Context) { pan.isEnabled = isEnabled }
  func handleUIGestureRecognizerAction(_ pan: UIPanGestureRecognizer, context: Context) {
    if pan.state == .began || pan.state == .changed { moved(context.converter.localLocation.x) }
  }

  final class Judge: NSObject, UIGestureRecognizerDelegate {
    func gestureRecognizerShouldBegin(_ recognizer: UIGestureRecognizer) -> Bool {
      guard let pan = recognizer as? UIPanGestureRecognizer else { return false }
      let speed = pan.velocity(in: pan.view)
      return abs(speed.x) > abs(speed.y)
    }
  }
}

/// Where everything in the chart goes.
private struct Plot {
  static let gap: CGFloat = 4
  let weeks: [WeekValue]
  let size: CGSize

  /// From one bar to the next. A short season's bars don't grow into blocks.
  private var step: CGFloat { (size.width + Self.gap) / CGFloat(max(1, weeks.count)) }
  private var top: Double { weeks.flatMap { [$0.value, $0.projected ?? 0] }.max() ?? 0 }
  private var bottom: Double { min(0, weeks.map(\.value).min() ?? 0) }

  func y(_ value: Double) -> CGFloat {
    let span = max(0.1, top - bottom)
    return CGFloat((top - value) / span) * size.height
  }

  func bar(_ index: Int, _ value: Double) -> CGRect {
    let (from, to) = (y(max(0, value)), y(min(0, value)))
    let width = min(32, step - Self.gap)
    return CGRect(x: CGFloat(index) * step + (step - Self.gap - width) / 2, y: from, width: width, height: max(2, to - from))
  }
}

/// What the chart's two shades are, at its title's other end.
public struct WeekKey: View {
  private let hasProjections: Bool

  public init(_ weeks: [WeekValue]) { hasProjections = weeks.contains { $0.projected != nil } }

  public var body: some View {
    HStack(spacing: 12) {
      one("Scored", Ink.accent)
      if hasProjections { one("Projected", Ink.accent.opacity(0.2)) }
    }
    .textRole(.detail)
    .foregroundStyle(Ink.detail)
    .lineLimit(1)
    .fixedSize()
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(hasProjections ? "Solid bars are points scored, pale bars what was projected" : "Points scored")
    .accessibilityAddTraits(.isStaticText)
  }

  private func one(_ name: String, _ fill: some ShapeStyle) -> some View {
    HStack(spacing: 5) {
      Circle().fill(fill).frame(width: 10, height: 10)
      Text(name)
    }
  }
}

private struct WeeksDescriptor: AXChartDescriptorRepresentable {
  let title: String
  let weeks: [WeekValue]
  let signed: Bool

  func makeChartDescriptor() -> AXChartDescriptor {
    let values = weeks.map(\.value) + [0]
    let points = AXNumericDataAxisDescriptor(
      title: "Points", range: (values.min() ?? 0)...(values.max() ?? 1), gridlinePositions: []
    ) { value in
      Spoken.figure(signed ? Figures.signed(value) : Figures.points(value))
    }
    let series = AXDataSeriesDescriptor(
      name: title, isContinuous: false, dataPoints: weeks.map { AXDataPoint(x: "Week \($0.week)", y: $0.value) })
    return AXChartDescriptor(
      title: title, summary: Spoken.weeks(title, weeks, signed: signed),
      xAxis: AXCategoricalDataAxisDescriptor(title: "Week", categoryOrder: weeks.map { "Week \($0.week)" }),
      yAxis: points, additionalAxes: [], series: [series])
  }
}
