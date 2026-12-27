import Design
import Glances
import SwiftUI

/// The widgets at the sizes iOS gives them on this phone, over what a widget has behind it.
struct WidgetsPage: View {
    // Two hours apart on one day, whatever the time zone.
    private let at = Calendar.current.date(bySettingHour: 13, minute: 42, second: 0, of: Date(timeIntervalSince1970: 1_796_500_000)) ?? .now
    private var glance: Glance { .sample(at: at) }
    private var long: Glance {
        Glance(
            title: "Quarterfinals", mine: .init(name: "The Unbearable Lightness", kind: .proj, score: "121.4", win: ">99%", share: 0.995, left: "9 left"),
            theirs: .init(name: "Kicker Truthers United", kind: .proj, score: "98.6", win: "<1%", share: 0.005, left: "9 left"), at: at)
    }

    var body: some View {
        Panel("Home Screen") {
            home(glance, .medium)
            HStack(spacing: 12) {
                home(long, .small)
                home(Glance(title: "2026 Season", mine: nil, theirs: nil, at: at), .small)
            }
            home(long, .medium)
        }
        Panel("Lock Screen") {
            HStack(spacing: 12) {
                view(glance, .rectangle).frame(width: 172, height: 76)
                view(glance, .circle).frame(width: 76, height: 76)
            }
            view(glance, .line)
        }
    }

    private func view(_ glance: Glance, _ shape: GlanceView.Shape) -> some View { GlanceView(glance: glance, shape: shape, now: at.addingTimeInterval(7200)) }
    private func home(_ glance: Glance, _ shape: GlanceView.Shape) -> some View {
        view(glance, shape)
            .padding(16)
            .frame(maxWidth: shape == .small ? 164 : .infinity)
            .frame(height: 164)
            .background(Color.tile, in: .rect(cornerRadius: 24, style: .continuous))
    }
}
