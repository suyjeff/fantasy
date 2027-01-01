#if TEST_LEAGUES
import Design
import Glances
import SwiftUI

/// The widgets at the sizes iOS gives them on this phone, over what a widget has behind it.
struct WidgetsPage: View {
    // On one day, whatever the time zone.
    private let at = Calendar.current.date(bySettingHour: 13, minute: 42, second: 0, of: Date(timeIntervalSince1970: 1_796_500_000)) ?? .now
    private var glance: Glance { .sample(at: at) }
    private var long: Glance {
        Glance(
            title: "Quarterfinals", mine: .init(id: "2", name: Longest.team, kind: .proj, score: "121.4", win: ">99%", share: 0.995, left: "9 to play"),
            theirs: .init(id: "3", name: "Kicker Truthers United", kind: .proj, score: "98.6", win: "<1%", share: 0.005, left: "9 to play"), at: at)
    }

    private var over: Glance {
        Glance(
            title: "Week 12", mine: .init(id: "1", name: "Marlow Mudlarks", kind: .final, score: "104.2", left: "Final"),
            theirs: .init(id: "4", name: "Dot Grid", kind: .final, score: "97.4", left: "Final"), at: at)
    }

    var body: some View {
        GroupTitle("Home Screen")
        VStack(spacing: 12) {
            HStack(spacing: 12) {
                home(glance, .small)
                home(long, .small)
            }
            home(glance, .medium)
            home(long, .medium)
            HStack(spacing: 12) {
                home(glance, .small, after: 7200)
                view(glance, .rectangle, after: 7200).frame(width: 170, height: 76)
            }
            home(glance, .medium, after: 7200)
            HStack(spacing: 12) {
                home(over, .small)
                home(Glance(title: "2026 Season", mine: nil, theirs: nil, at: at), .small)
            }
        }
        .onPage()
        Panel("Lock Screen") {
            HStack(spacing: 12) {
                view(glance, .rectangle).frame(width: 172, height: 76)
                view(glance, .circle).frame(width: 76, height: 76)
            }
            view(glance, .line).textRole(.detail)
        }
    }

    private func view(_ glance: Glance, _ shape: GlanceView.Shape, after seconds: Double = 60) -> some View {
        GlanceView(glance: glance, shape: shape, now: at.addingTimeInterval(seconds))
    }
    private func home(_ glance: Glance, _ shape: GlanceView.Shape, after seconds: Double = 60) -> some View {
        view(glance, shape, after: seconds)
            .padding(16)
            .frame(maxWidth: shape == .small ? 170 : .infinity)
            .frame(height: 170)
            .ground(.panel, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
    }
}
#endif
