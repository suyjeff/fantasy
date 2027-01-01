import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Whether you think they would accept, which moves your own odds for trades like it. Only for two teams and no FAAB.
struct GradePanel: View {
    let slice: DealSlice
    let league: League
    @Environment(AppModel.self) private var app
    @State private var trouble: String?
    @State private var saved = 0
    @State private var saving = 0
    /// What was just said, until the answer has it too.
    @State private var said: GradeArg?

    var body: some View {
        // A link that was shared can have them first.
        if let me = app.me?.id, slice.deal.teams.contains(me), let trade = TradeArg(slice.deal, from: me), !slice.whys.isEmpty {
            let graded = said?.trade == trade ? said?.grade : slice.graded
            let title = "Your Guess: Will They Accept?"
            Panel(title) {
                VStack(alignment: .leading, spacing: 12) {
                    Segments(title, selection: Binding { graded } set: { save(GradeArg(trade, $0)) }, options: Grade.allCases.map { (value: Grade?.some($0), title: TradeWords.grade($0)) })
                    if graded == .no {
                        Beside {
                            Text("Reason").textRole(.body).accessibilityHidden(true)
                            Spacer(minLength: 0)
                            OptionMenu("Reason", selection: why(trade), options: whys, look: .words)
                        }
                        .frame(minHeight: 32)
                    }
                    Beside(spacing: 12) {
                        Footnote("Changes the odds you see for this manager. Only you see it.")
                        if graded != nil { Button("Clear") { save(GradeArg(trade, nil)) }.contentAction().accessibilityLabel("Clear your guess") }
                    }
                    if let trouble { Text(trouble).textRole(.body).toned(.neg).fixedSize(horizontal: false, vertical: true) }
                }
                .padding(.top, 2)
            }
            .feels(.tick, saved)
            .onChange(of: slice) { if saving == 0, said?.trade != trade || said?.grade == slice.graded { said = nil } }
        }
    }

    /// Which of the reasons it is, by where it stands in the list: two can be about players they won't move.
    private var whys: [OptionMenu<Int?>.Option] {
        [.init(nil, "Choose a reason")] + slice.whys.enumerated().map { index, why in .init(index, why.label) }
    }
    private func why(_ trade: TradeArg) -> Binding<Int?> {
        Binding { slice.why.flatMap { why in slice.whys.firstIndex { $0.key == why && $0.player == slice.whyPlayer } } } set: { index in
            let reason = index.map { slice.whys[$0] }
            save(GradeArg(trade, .no, why: reason?.key, player: reason?.player))
        }
    }

    private func save(_ grade: GradeArg) {
        said = grade
        saving += 1
        Task {
            defer { saving -= 1 }
            do {
                try await league.grade(grade)
                (trouble, saved) = (nil, saved + 1)
            } catch {
                trouble = error.said(or: "That didn’t work. Try again.")
                if said == grade { said = nil }
            }
        }
    }
}
