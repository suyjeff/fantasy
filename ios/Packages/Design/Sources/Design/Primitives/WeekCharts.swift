import Accessibility
import Charts
import SwiftUI

/// The last weeks as a small line beside a figure, with what was projected fainter behind it.
public struct Sparkline: View {
  private let title: String
  private let weeks: [WeekValue]
  @ScaledMetric(relativeTo: .body) private var width = 56.0
  @ScaledMetric(relativeTo: .body) private var height = 24.0
  @Environment(\.designAccent) private var accent

  /// `title` says what the points are, for VoiceOver: "Points by week".
  public init(_ title: String, _ weeks: [WeekValue]) {
    self.title = title
    self.weeks = weeks
  }

  public var body: some View {
    Chart {
      ForEach(weeks.filter { $0.projected != nil }) { week in
        LineMark(x: .value("Week", Double(week.week)), y: .value("Points", week.projected ?? 0), series: .value("Line", "Projected"))
          .foregroundStyle(Color.ink(.detail).opacity(0.5))
      }
      ForEach(weeks) { week in
        LineMark(x: .value("Week", Double(week.week)), y: .value("Points", week.value), series: .value("Line", "Scored"))
          .foregroundStyle(Color.ink(accent.ink))
      }
      ForEach(weeks.suffix(1)) { week in
        PointMark(x: .value("Week", Double(week.week)), y: .value("Points", week.value))
          .symbolSize(24)
          .foregroundStyle(Color.ink(accent.ink))
      }
    }
    .chartXAxis(.hidden)
    .chartYAxis(.hidden)
    .chartLegend(.hidden)
    .chartXScale(domain: span)
    .frame(width: width, height: height)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Spoken.weeks(title, weeks))
  }

  private var span: ClosedRange<Double> {
    let first = Double(weeks.map(\.week).min() ?? 0)
    let last = Double(weeks.map(\.week).max() ?? 1)
    return (first - 0.5)...(last + 0.5)
  }
}

/// A bar for every week: points, with a mark where the projection was, or changes, up or down from zero.
public struct WeekBars: View {
  private let title: String
  private let weeks: [WeekValue]
  private let signed: Bool
  private let selected: Int?
  private let picked: Binding<Int?>?
  @ScaledMetric(relativeTo: .caption2) private var height = 96.0
  @Environment(\.designAccent) private var accent
  @Environment(\.dynamicTypeSize) private var size

  /// `selected` dims every other week, for whatever picks one.
  public init(_ title: String, _ weeks: [WeekValue], signed: Bool = false, selected: Int? = nil) {
    self.title = title
    self.weeks = weeks
    self.signed = signed
    self.selected = selected
    picked = nil
  }
  /// A finger along the bars picks one, which stays picked.
  public init(_ title: String, _ weeks: [WeekValue], signed: Bool = false, picked: Binding<Int?>) {
    self.title = title
    self.weeks = weeks
    self.signed = signed
    selected = picked.wrappedValue
    self.picked = picked
  }

  public var body: some View {
    Chart {
      ForEach(weeks) { week in
        BarMark(x: .value("Week", String(week.week)), y: .value("Points", week.value))
          .cornerRadius(2)
          .foregroundStyle(color(week))
          .opacity(selected == nil || selected == week.week ? 1 : 0.4)
      }
      ForEach(weeks.filter { $0.projected != nil }) { week in
        PointMark(x: .value("Week", String(week.week)), y: .value("Points", week.projected ?? 0))
          .symbolSize(16)
          .foregroundStyle(Color.ink(.detail))
      }
    }
    .chartLegend(.hidden)
    .chartYAxis(.hidden)
    .chartXAxis {
      AxisMarks(values: labelled) { mark in
        AxisValueLabel {
          Text(mark.as(String.self) ?? "").textRole(.axis).foregroundStyle(Color.ink(.detail))
        }
      }
    }
    .modifier(Scrubbed(picked: picked))
    .frame(height: height)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Spoken.weeks(title, weeks, signed: signed))
    .accessibilityChartDescriptor(WeeksDescriptor(title: title, weeks: weeks, signed: signed))
  }

  /// Every week, or the ends at sizes where they'd run together.
  private var labelled: [String] {
    let all = weeks.map { String($0.week) }
    guard size.isAccessibilitySize, all.count > 2 else { return all }
    return [all[0], all[all.count - 1]]
  }

  private func color(_ week: WeekValue) -> Color {
    if !signed { return .ink(accent.ink) }
    return .ink(week.value >= 0 ? .up : .down)
  }
}

/// Sets `picked` to the week under a finger. A lift is not a pick of nothing.
private struct Scrubbed: ViewModifier {
  let picked: Binding<Int?>?

  func body(content: Content) -> some View {
    if let picked {
      content
        .chartXSelection(value: Binding<String?> { picked.wrappedValue.map { String($0) } } set: { new in
          if let week = new.flatMap({ Int($0) }), week != picked.wrappedValue { picked.wrappedValue = week }
        })
        .sensoryFeedback(.tick, trigger: picked.wrappedValue)
    } else {
      content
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
