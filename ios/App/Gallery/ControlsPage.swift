import Design
import SwiftUI

struct ControlsPage: View {
    @State private var part = "Standings"
    @State private var shown = "all"
    @State private var weeks = "season"
    @State private var value = 0.5
    @State private var on = true

    var body: some View {
        Segments("Part", selection: $part, options: ["Power Rank", "Standings", "Bracket"].map { ($0, $0) }).onPage()
        PageHead {
            FilterRow {
                OptionMenu("Shown", selection: $shown, options: [.init("all", "Everyone"), .init("free", "Free agents"), .init("mine", "Your team")])
                MenuChip("WR", on: true)
                MenuChip("Sorted by points a week")
            }
        }
        Panel("Buttons") {
            VStack(alignment: .leading, spacing: 8) {
                Button("Build a Trade") {}.contentAction(main: true, wide: true)
                Beside(spacing: 8) {
                    Button("Compare") {}.contentAction()
                    Button("Erase", role: .destructive) {}.contentAction()
                    Button("Disabled") {}.contentAction(main: true).disabled(true)
                }
                HStack(spacing: 12) {
                    Button {} label: { IconImage(.share, size: 24) }.roundAction("Share")
                    Button {} label: { IconImage(.add, size: 28) }.floatingAction("Build a Trade")
                    Button {} label: { Cross() }.buttonStyle(.tile).accessibilityLabel("Remove")
                    LetterBadge(letter: "A", best: true)
                    LetterBadge(letter: "B")
                }
            }
        }
        Panel("A Menu Beside a Title") {
            OptionMenu("Weeks ahead", selection: $weeks, options: [.init("season", "Regular Season", detail: "Every week counts the same"), .init("playoffs", "Through the Playoffs")], look: .words)
        } content: {
            Toggle(isOn: $on) { Text("Weekly Power Rank").textRole(.body) }.frame(minHeight: 44)
            Slider(value: $value, in: 0...1, step: 0.1) { Text("Playoff weight") }.frame(minHeight: 44)
        }
    }
}
