#if TEST_LEAGUES
import Design
import SwiftUI

struct ControlsPage: View {
    @State private var part = "Standings"
    @State private var shown = "all"
    @State private var weeks = "season"
    @State private var value = 0.5
    @State private var on = true
    @State private var week: Int? = 9

    var body: some View {
        Segments("Part", selection: $part, options: ["Power Rank", "Standings", "Bracket"].map { ($0, $0) }).onPage()
        // Room for all of them at the largest type too: the audit measures a row that is scrolled out of sight against whatever is there.
        WeekMenu("Week", [WeekStop(nil, name: "Week 13", mark: "Now", spoken: "Week 13, now")] + (9...12).reversed().map { WeekStop($0, name: "Week \($0)", mark: $0 % 3 == 0 ? "L" : "W", tone: $0 % 3 == 0 ? .neg : .pos, spoken: "Week \($0), \($0 % 3 == 0 ? "lost" : "won")") }, selection: $week, room: 400) {}
            .frame(maxWidth: .infinity, alignment: .leading)
            .onPage()
        PageHead {
            FilterRow {
                OptionMenu("Shown", selection: $shown, options: [.init("all", "Everyone"), .init("free", "Free agents"), .init("mine", "Your team")])
                MenuChip("WR", on: true)
                MenuChip("Sort by Pts/wk")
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
            Switch(isOn: $on) { Text("Weekly Power Rank").textRole(.body) }
            ValueSlider("Playoff weight", value: $value, in: 0...1, step: 0.1, said: Spoken.figure(value.formatted(.percent)))
        }
    }
}
#endif
