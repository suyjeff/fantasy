import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Your own projection for a player: seven stops off the app's, for this week or the rest of the season. The app's figure
/// stays where it is, and yours stands beside it.
struct YourReadPanel: View {
    let slice: PlayerSlice
    let yours: PlayerSlice.YourRead
    let league: League
    @State private var stop: Int
    @State private var scope: ReadScope
    @State private var saving = 0
    /// The stop a finger took hold of it at. What it sets is saved once, where it lets go.
    @State private var heldFrom: Int?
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
        Panel("Your Projection") {
            if !isNone {
                OptionMenu("How long", selection: lasting, options: [.init(.week, "Week \(yours.week) only"), .init(.season, "Rest of season")], look: .words)
            }
        } content: {
            VStack(alignment: .leading, spacing: 8) {
                if !cells.isEmpty { StatCells(cells) }
                // The slider's own end labels are drawn and never read out.
                HStack(spacing: 10) {
                    end(ends.first).accessibilityLabel("From \(Spoken.figure(ends.first))")
                    ValueSlider("Your projection", value: picked, in: 0...Double(max(1, yours.stops.count - 1)), step: 1, said: isNone ? "Same as projected" : Spoken.figure(label)) { held in
                        let from = heldFrom
                        heldFrom = held ? stop : nil
                        if !held { if let from, from != stop { save() } else { catchUp() } }
                    }
                        .accessibilityIdentifier("your-read")
                    end(ends.last).accessibilityLabel("To \(Spoken.figure(ends.last))")
                }
                if let trouble { Text(trouble).textRole(.detail).toned(.neg).fixedSize(horizontal: false, vertical: true) }
            }
            .padding(.top, 4)
        }
        .feels(.tick, stop)
        .onChange(of: yours) { catchUp() }
        // Here and not where it failed: that knows only the slice from when it began.
        .onChange(of: saving) { if saving == 0, trouble != nil { catchUp() } }
    }

    private var cells: [StatItem] {
        var out: [StatItem] = []
        if let model = PlayerWords.model(slice) { out.append(StatItem("Week \(yours.week)", model, said: "Projected \(Spoken.figure(model)) in week \(yours.week)", id: "model")) }
        if let sleeper = PlayerWords.sleeper(slice) { out.append(StatItem("Sleeper’s projection", sleeper)) }
        // On his bye there is no figure to move, only how far.
        if let mine = PlayerWords.yours(slice) {
            out.append(StatItem("Yours, \(label)", mine, tone: .accent, said: "Yours \(Spoken.figure(mine)), \(Spoken.figure(label))", id: "yours"))
        } else if !isNone {
            out.append(StatItem("Yours", label, tone: .accent))
        }
        return out
    }
    private func end(_ text: String) -> some View { Text(text).textRole(.smallFigure, quiet: true).foregroundStyle(Ink.detail).fixedSize() }

    private var label: String { yours.stops.indices.contains(stop) ? yours.stops[stop].label : "" }
    private var ends: (first: String, last: String) { (yours.stops.first?.label ?? "", yours.stops.last?.label ?? "") }
    private var isNone: Bool { !yours.stops.indices.contains(stop) || yours.stops[stop].pct == 0 }

    // Only a finger saves: `settle` moves the slider too.
    private var picked: Binding<Double> {
        Binding { Double(stop) } set: { new in
            let new = Int(new.rounded())
            guard new != stop, yours.stops.indices.contains(new) else { return }
            stop = new
            // VoiceOver moves it without ever holding it.
            if heldFrom == nil { save() }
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
            do { try await league.setRead(read) } catch {
                trouble = "Couldn’t save your projection. Try again."
                Feel.error.play()
            }
            saving -= 1
        }
    }
    /// Goes by the slice again, unless a finger has it, or what was said last is still on its way into one.
    private func catchUp() {
        if heldFrom != nil { return }
        let failed = saving == 0 && trouble != nil
        if !failed, let said, said.pct != yours.pct || (said.pct != 0 && said.scope != yours.scope) { return }
        (stop, scope, said) = (yours.stop, yours.lasts, nil)
    }
}
