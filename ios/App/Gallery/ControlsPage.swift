import Design
import SwiftUI

/// The system controls the app uses as they come, in the app's accent, and the one menu of its own.
struct ControlsPage: View {
    @State private var segment = "Lineup"
    @State private var horizon = "season"
    @State private var read = 0.0
    @State private var open = true

    var body: some View {
        Panel("Buttons") {
            Button("Build a trade") {}.prominentAction().accessibilityIdentifier("glass-prominent")
            Button("Compare") {}.contentAction()
            Button("Skip") {}.buttonStyle(.glass).accessibilityIdentifier("glass-plain")
        }
        .controlSize(.large)
        Panel("Small ones") {
            HStack(spacing: 12) {
                Button {} label: { Cross() }.buttonStyle(.tile).accessibilityLabel("Remove")
                LetterBadge(letter: "A")
                MenuChip("Your Games")
            }
        }
        Panel("Choices") {
            Picker("Section", selection: $segment) {
                ForEach(["Lineup", "Waivers", "Roster"], id: \.self) { Text($0) }
            }
            .pickerStyle(.segmented)
            FilterRow {
                OptionMenu("Shown", selection: $horizon, options: [.init("season", "Everyone"), .init("playoffs", "Available"), .init("week", "Your team")])
                OptionMenu("Over", selection: $horizon, options: [.init("season", "Weeks ahead"), .init("playoffs", "Playoffs"), .init("week", "This week")])
            }
            OptionMenu("Horizon", selection: $horizon, options: [
                .init("season", "Rest of season", detail: "Every week counts the same"),
                .init("playoffs", "Playoffs", detail: "Weeks 15 to 17 count most"),
                .init("week", "This week"),
            ], plain: true)
        }
        Panel("Your read") {
            Slider(value: $read, in: -3...3, step: 1) { Text("Your read") }
                .accessibilityValue(read == 0 ? "Same as the model" : Spoken.figure(Figures.signed(read)))
        }
        Panel("More below") {
            DisclosureGroup(isExpanded: $open) {
                Text("The part you read once.").textRole(.rowDetail).frame(maxWidth: .infinity, alignment: .leading)
            } label: {
                Text("How this is worked out").textRole(.rowName).frame(minHeight: 44)
            }
        }
        Panel {
            EmptyState("No trades yet", icon: .trades, detail: "Ideas appear as the search finds them.")
        }
    }
}
