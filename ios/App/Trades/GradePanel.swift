import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Whether you think they would take it, which moves your own odds for trades like it. Only for two teams and no money.
struct GradePanel: View {
    let slice: DealSlice
    let league: League
    @State private var trouble: String?
    @State private var saved = 0

    var body: some View {
        if let me = slice.deal.teams.first, let trade = TradeArg(slice.deal, from: me), !slice.whys.isEmpty {
            Panel("Would They Take It?", footnote: "Yours alone. It moves the odds you see for trades like this one.") {
                Picker("Would they take it?", selection: Binding { slice.graded } set: { save(GradeArg(trade, $0)) }) {
                    ForEach(Grade.allCases, id: \.self) { Text(TradeWords.grade($0)).tag(Grade?.some($0)) }
                }
                .pickerStyle(.segmented)
                if slice.graded == .no {
                    OptionMenu("Why not", selection: why(trade), options: whys)
                }
                if slice.graded != nil { Button("Clear") { save(GradeArg(trade, nil)) }.frame(minHeight: 44) }
                if let trouble { Text(trouble).textRole(.rowDetail).toned(.neg) }
            }
            .sensoryFeedback(.tick, trigger: saved)
        }
    }

    /// Which of the reasons it is, by where it stands in the list: two can be about players they won't move.
    private var whys: [OptionMenu<Int?>.Option] {
        var out = [OptionMenu<Int?>.Option(nil, "Say why")]
        for (index, why) in slice.whys.enumerated() { out.append(.init(index, why.label.prefix(1).uppercased() + why.label.dropFirst())) }
        return out
    }
    private func why(_ trade: TradeArg) -> Binding<Int?> {
        Binding { slice.why.flatMap { why in slice.whys.firstIndex { $0.key == why } } } set: { index in
            let reason = index.map { slice.whys[$0] }
            save(GradeArg(trade, .no, why: reason?.key, player: reason?.player))
        }
    }

    private func save(_ grade: GradeArg) {
        Task {
            do {
                try await league.grade(grade)
                (trouble, saved) = (nil, saved + 1)
            } catch {
                trouble = error.localizedDescription
            }
        }
    }
}
