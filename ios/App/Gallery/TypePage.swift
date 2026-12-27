import Design
import SwiftUI

struct TypePage: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.colorSchemeContrast) private var contrast
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        Panel {
            Text(launched).textRole(.rowDetail).accessibilityIdentifier("launched")
            if !DesignFonts.missing.isEmpty {
                Text("Missing fonts: \(DesignFonts.missing.joined(separator: ", "))")
                    .textRole(.rowDetail).toned(.neg).accessibilityIdentifier("missing-fonts")
            }
        }
        Panel("Type") {
            Text("104.2").textRole(.heroScore).accessibilityLabel("Score 104.2")
            Text("Power Rank").textRole(.screenTitle)
            Text("Rowan Ashby").textRole(.trayTitle)
            Text("Section header").textRole(.sectionHeader)
            Text("Row name, Šimon Núñez").textRole(.rowName)
            Text("124.8  +3.1  −0.4  >99%").textRole(.rowFigure)
            Text("A sentence that is read and not scanned.").textRole(.prose)
            Text("What a chip says").textRole(.chip)
            Text("Row detail, plays at Atlanta").textRole(.rowDetail)
            Text("Week 12").textRole(.axis)
        }
        Panel("Colour") {
            Text("Up, better").textRole(.rowName).toned(.pos)
            Text("Down, worse").textRole(.rowName).toned(.neg)
            Text("Warning").textRole(.rowName).toned(.warn)
            Text("Detail").textRole(.rowName).foregroundStyle(Color.ink(.detail))
            ForEach(Accent.allCases, id: \.self) { accent in
                Text("\(accent.rawValue.capitalized) accent").textRole(.rowName).toned(.accent).accent(accent)
            }
        }
    }

    /// What the app opened as, which the UI tests check before they trust a picture.
    private var launched: String {
        let type = size == .accessibility5 ? "largest type" : size == .large ? "default type" : "another type size"
        return "\(scheme == .dark ? "Dark" : "Light"), \(contrast == .increased ? "increased" : "standard") contrast, \(type)"
    }
}
