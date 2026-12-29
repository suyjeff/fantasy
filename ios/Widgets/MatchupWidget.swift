import Design
import Glances
import SwiftUI
import WidgetKit

@main
struct Widgets: WidgetBundle {
    init() { DesignFonts.register() }

    var body: some Widget { MatchupWidget() }
}

/// Your matchup as the app last had it. It can't be live, since iOS redraws a widget only so often, so it says how old it is.
struct MatchupWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "matchup", provider: Glancing()) { moment in
            Shaped(moment: moment)
                .themed(moment.theme)
                // Outside the line above, so it has to be told too.
                .containerBackground(for: .widget) { Rectangle().fill(Ink.panel).themed(moment.theme) }
                .widgetURL(Glance.link)
        }
        .configurationDisplayName("Matchup")
        .description("Your score and odds this week.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryCircular, .accessoryInline])
    }
}

private struct Shaped: View {
    let moment: Moment
    @Environment(\.widgetFamily) private var family

    var body: some View {
        GlanceView(glance: moment.glance, shape: shape, now: moment.date)
    }

    private var shape: GlanceView.Shape {
        switch family {
        case .systemMedium: .medium
        case .accessoryRectangular: .rectangle
        case .accessoryCircular: .circle
        case .accessoryInline: .line
        default: .small
        }
    }
}

struct Moment: TimelineEntry {
    let date: Date
    let glance: Glance?
    /// The app's colours.
    var theme = Theme(named: UserDefaults(suiteName: Glance.group)?.string(forKey: "colors")) ?? .standard
}

/// Reads what the app left. The app asks for it to be read again whenever that changes; by itself it only turns "3:42 PM" into
/// a day, and then a date.
struct Glancing: TimelineProvider {
    private var glance: Glance? { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Glance.group).flatMap { Glance.read(in: $0) } }

    func placeholder(in context: Context) -> Moment { Moment(date: .now, glance: .sample(at: .now)) }
    func getSnapshot(in context: Context, completion: @escaping @Sendable (Moment) -> Void) {
        // In the widget gallery, with nothing of yours to show yet.
        completion(Moment(date: .now, glance: glance ?? (context.isPreview ? .sample(at: .now) : nil)))
    }
    func getTimeline(in context: Context, completion: @escaping @Sendable (Timeline<Moment>) -> Void) {
        let (now, glance) = (Date.now, glance)
        completion(Timeline(entries: ([now] + (glance?.turns(after: now) ?? [])).map { Moment(date: $0, glance: glance) }, policy: .never))
    }
}
