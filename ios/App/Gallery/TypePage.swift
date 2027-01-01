#if TEST_LEAGUES
import Design
import SwiftUI

struct TypePage: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.colorSchemeContrast) private var contrast
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        Panel {
            Text(launched).detailed().accessibilityIdentifier("launched")
            if !DesignFonts.missing.isEmpty {
                Text("Missing fonts: \(DesignFonts.missing.joined(separator: ", "))").textRole(.detail).toned(.neg).accessibilityIdentifier("missing-fonts")
            }
        }
        Panel("Type") {
            VStack(alignment: .leading, spacing: 6) {
                ForEach(TypeRole.allCases, id: \.self) { role in Text(sample(role)).textRole(role).accessibilityLabel("\(role), \(sample(role))") }
            }
        }
        Panel("Color") {
            VStack(alignment: .leading, spacing: 6) {
                ForEach([Ink.words, .detail, .faint, .accent, .up, .down, .warn], id: \.self) { ink in Text("\(ink)".capitalized).textRole(.body).foregroundStyle(ink) }
            }
        }
    }

    private func sample(_ role: TypeRole) -> String {
        switch role {
        case .hero: "104.2"
        case .large: "Week 13"
        case .title: "Points by Week"
        case .body: "Šimon Núñez"
        case .figure: "124.8 +3.1 −0.4 >99%"
        case .detail: "at Atlanta, Sunday 1:00 PM"
        case .label: "On waivers until Friday"
        case .smallFigure: "88.0–121.4"
        }
    }

    /// What the app opened as, which the UI tests check before they trust a picture.
    private var launched: String {
        let type = size == .accessibility5 ? "largest type" : size == .large ? "default type" : "another type size"
        return "\(scheme == .dark ? "Dark" : "Light"), \(contrast == .increased ? "increased" : "standard") contrast, \(type)"
    }
}

/// Each theme on its own page colour, and a player's sheet in the hardest of the teams' colours.
struct ThemesPage: View {
    var body: some View {
        ForEach(Theme.choices + ["WAS", "PIT", "LV"].map(Theme.team), id: \.self) { theme in
            Panel(theme.name) {
                Text("Detail")
            } content: {
                VStack(alignment: .leading, spacing: 12) {
                    Pair(.inset, mine: .first) { place in
                        Text(place == .first ? "Yours" : "Theirs").textRole(.body)
                        Text("8 wins, 3 losses").detailed()
                    }
                    FlowOfPills()
                    Beside(spacing: 8) {
                        Button("Build") {}.contentAction(main: true)
                        Button("Compare") {}.contentAction()
                    }
                }
            }
            .padding(.top, Card.gap)
            .background(Ink.page)
            .themed(theme)
        }
    }
}

/// A word in every tone.
struct FlowOfPills: View {
    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 6) { pills }
            VStack(alignment: .leading, spacing: 6) { pills }
        }
    }

    @ViewBuilder private var pills: some View {
        Pill("Up 2", tone: .pos)
        Pill("Out", tone: .neg)
        Pill("1 swap", tone: .warn, icon: .swap)
        Pill("Yours", tone: .accent)
        Pill("Bye")
    }
}
#endif
