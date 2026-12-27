import Accessibility
import SwiftUI
import UIKit

/// A bar for every week: points over a level that is what was usually projected, or changes, up or down from zero. One level
/// and no line from week to week: the bars are the data, and a line between them would look like more of it.
public struct WeekBars: View {
  private let title: String
  private let weeks: [WeekValue]
  private let signed: Bool
  private let picked: Binding<Int?>?
  @ScaledMetric(relativeTo: .caption2) private var height = 112.0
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
          Rectangle().fill(Ink.accent.opacity(0.07))
          if !signed, let level = Figures.usual(weeks) { Rectangle().fill(Ink.accent.opacity(0.17)).padding(.top, plot.y(level)) }
          ForEach(weeks.indices, id: \.self) { index in bar(index, plot) }
        }
        .contentShape(Rectangle())
        .gesture(SpatialTapGesture().onEnded { pick(at: $0.location.x, space.size.width) }, isEnabled: picked != nil)
        .gesture(SidewaysPan(isEnabled: picked != nil) { pick(at: $0, space.size.width) })
      }
      .frame(height: height)
      .clipShape(UnevenRoundedRectangle(topLeadingRadius: 14, bottomLeadingRadius: 6, bottomTrailingRadius: 6, topTrailingRadius: 14, style: .continuous))
      HStack(spacing: 0) {
        ForEach(weeks.indices, id: \.self) { index in
          Text(labelled(index) ? "\(weeks[index].week)" : " ")
            .textRole(.mark, weight: weeks[index].value == 0 ? .regular : .medium)
            .foregroundStyle(weeks[index].value == 0 ? Ink.detail : .words)
            .lineLimit(1).fixedSize().frame(maxWidth: .infinity)
        }
      }
      .padding(.horizontal, Plot.inset)
    }
    .sensoryFeedback(.tick, trigger: picked?.wrappedValue)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Spoken.weeks(title, weeks, signed: signed))
    .accessibilityChartDescriptor(WeeksDescriptor(title: title, weeks: weeks, signed: signed))
  }

  @ViewBuilder private func bar(_ index: Int, _ plot: Plot) -> some View {
    let week = weeks[index]
    let chosen = picked?.wrappedValue
    if week.value != 0 {
      let box = plot.bar(index)
      RoundedRectangle(cornerRadius: 4, style: .continuous)
        .fill(!signed ? Ink.accent : week.value > 0 ? .up : .down)
        .opacity(chosen == nil || chosen == week.week ? 1 : 0.4)
        .frame(width: box.width, height: box.height)
        .offset(x: box.minX, y: box.minY)
    }
  }

  /// Every week, or the ends at sizes where they'd run together.
  private func labelled(_ index: Int) -> Bool { !size.isAccessibilitySize || index == 0 || index == weeks.count - 1 }

  private func pick(at x: CGFloat, _ width: CGFloat) {
    guard !weeks.isEmpty else { return }
    let step = (width - 2 * Plot.inset) / CGFloat(weeks.count)
    let index = Swift.min(weeks.count - 1, Swift.max(0, Int((x - Plot.inset) / step)))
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
  static let inset: CGFloat = 7
  let weeks: [WeekValue]
  let size: CGSize

  private var step: CGFloat { (size.width - 2 * Self.inset) / CGFloat(max(1, weeks.count)) }
  private var top: Double { weeks.map(\.value).max().map { max($0, Figures.usual(weeks) ?? 0) } ?? 0 }
  private var bottom: Double { min(0, weeks.map(\.value).min() ?? 0) }

  func y(_ value: Double) -> CGFloat {
    let span = max(0.1, top - bottom)
    let (above, below): (CGFloat, CGFloat) = (10, bottom < 0 ? 10 : 0)
    return above + CGFloat((top - value) / span) * (size.height - above - below)
  }

  func bar(_ index: Int) -> CGRect {
    let (from, to) = (y(max(0, weeks[index].value)), y(min(0, weeks[index].value)))
    let width = min(18, step * 0.62)
    return CGRect(x: Self.inset + CGFloat(index) * step + (step - width) / 2, y: from, width: width, height: max(2, to - from))
  }
}

/// What the chart's two shades are, at its title's other end.
public struct WeekKey: View {
  private let usual: String?

  public init(_ weeks: [WeekValue]) { usual = Figures.usual(weeks).map(Figures.points) }

  public var body: some View {
    HStack(spacing: 12) {
      HStack(spacing: 5) {
        RoundedRectangle(cornerRadius: 3, style: .continuous).fill(Ink.accent).frame(width: 9, height: 13)
        Text("Scored")
      }
      if let usual {
        HStack(spacing: 5) {
          RoundedRectangle(cornerRadius: 3, style: .continuous).fill(Ink.accent.opacity(0.22)).frame(width: 13, height: 13)
          Text("Projected")
          Text(usual).textRole(.detailFigure).foregroundStyle(Ink.words)
        }
      }
    }
    .textRole(.pill, weight: .regular)
    .foregroundStyle(Ink.detail)
    .lineLimit(1)
    .fixedSize()
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(usual.map { "Usually projected \(Spoken.figure($0))" } ?? "Points scored")
    .accessibilityAddTraits(.isStaticText)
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
