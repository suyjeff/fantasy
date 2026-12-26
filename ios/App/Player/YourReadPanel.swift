import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Your read on a player: seven stops off his projection, for this week or the rest of the season. The model's figure stays
/// where it is, and yours stands beside it, marked.
struct YourReadPanel: View {
    let slice: PlayerSlice
    let yours: PlayerSlice.YourRead
    let league: League
    @State private var stop: Int
    @State private var scope: ReadScope
    @State private var saving = 0
    /// The last one set, until a slice comes back with it: one from before would move the slider under the finger.
    @State private var said: ReadArg?
    @State private var trouble: String?

    init(slice: PlayerSlice, yours: PlayerSlice.YourRead, league: League) {
        self.slice = slice
        self.yours = yours
        self.league = league
        _stop = State(initialValue: yours.stop)
        _scope = State(initialValue: yours.lasts)
    }

    var body: some View {
        Panel("Your Read") {
            Beside(alignment: .top, spacing: 8) {
                if let model = PlayerWords.model(slice) { Figure("Model, week \(yours.week)", model, size: .large).tiled().accessibilityIdentifier("model") }
                if let mine = PlayerWords.yours(slice) { Figure("Yours", mine, detail: label, size: .large, tone: .accent).tiled().accessibilityIdentifier("yours") }
                // On his bye there is no figure to move.
                else if !isNone { Figure("Yours", label, size: .large, tone: .accent).tiled() }
            }
            .fixedSize(horizontal: false, vertical: true)
            // The slider's own end labels are drawn and never read out.
            HStack(spacing: 10) {
                Text(ends.first).detailed().accessibilityLabel("From \(Spoken.figure(ends.first))")
                Slider(value: picked, in: 0...Double(max(1, yours.stops.count - 1)), step: 1) { Text("Your read") }
                    .frame(minHeight: 44)
                    .accessibilityValue(isNone ? "Same as the model" : Spoken.figure(label))
                    .accessibilityIdentifier("your-read")
                Text(ends.last).detailed().accessibilityLabel("To \(Spoken.figure(ends.last))")
            }
            if !isNone {
                Picker("How long", selection: lasting) {
                    Text("Week \(yours.week) only").tag(ReadScope.week)
                    Text("Rest of season").tag(ReadScope.season)
                }
                .pickerStyle(.segmented)
            }
            if let trouble { Text(trouble).textRole(.rowDetail).toned(.neg) }
        }
        .sensoryFeedback(.tick, trigger: stop)
        .onChange(of: yours) {
            if let said, said.pct != yours.pct || (said.pct != 0 && said.scope != yours.scope) { return }
            settle()
        }
        // Here and not where it failed: that knows only the slice from when it began.
        .onChange(of: saving) { if saving == 0, trouble != nil { settle() } }
    }

    private var label: String { yours.stops.indices.contains(stop) ? yours.stops[stop].label : "" }
    private var ends: (first: String, last: String) { (yours.stops.first?.label ?? "", yours.stops.last?.label ?? "") }
    private var isNone: Bool { !yours.stops.indices.contains(stop) || yours.stops[stop].pct == 0 }

    // Only a finger saves: `settle` moves the slider too.
    private var picked: Binding<Double> {
        Binding { Double(stop) } set: { new in
            let new = Int(new.rounded())
            guard new != stop, yours.stops.indices.contains(new) else { return }
            stop = new
            save()
        }
    }
    private var lasting: Binding<ReadScope> {
        Binding { scope } set: { new in
            guard new != scope else { return }
            scope = new
            save()
        }
    }

    /// Goes on if the tray is closed meanwhile.
    private func save() {
        let read = ReadArg(slice.player.id, pct: yours.stops[stop].pct, scope: scope)
        said = read
        saving += 1
        trouble = nil
        Task {
            do { try await league.setRead(read) } catch { trouble = "Your read wasn't saved." }
            saving -= 1
        }
    }
    private func settle() { (stop, scope, said) = (yours.stop, yours.lasts, nil) }
}
