import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Where the builder grows out of when it is over the tab bar.
enum BuilderSource {
    static let id = "builder"
}

/// The trade you left half built, over the tab bar.
struct DraftAccessory: View {
    let deal: DealArg
    let league: League
    @State private var summary: String?
    @Environment(AppModel.self) private var app

    var body: some View {
        Button { app.build() } label: {
            HStack(spacing: 8) {
                IconImage(.trades, size: 20)
                Text(summary ?? "Your trade").textRole(.rowDetail).lineLimit(1)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 14)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
        .accessibilityLabel("Trade builder, \(TradeWords.spoken(summary: summary ?? ""))")
        .accessibilityIdentifier("draft")
        .task(id: league.round) { await read() }
        .onChange(of: deal) { Task { await read() } }
    }

    private func read() async { if let slice = try? await league.ask(.deal, PriceArg(deal)) { summary = slice.summary } }
}

/// The way into the builder, and the last trade thrown away.
struct BuildPanel: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        if app.me != nil {
            Panel {
                Menus {
                    Button(app.deal == nil ? "Build a Trade" : "Back to Your Trade") { app.build() }.contentAction().accessibilityIdentifier("build")
                    if let discarded = app.discarded { Button("Undo Discard") { app.build(discarded) }.frame(minHeight: 44) }
                }
                if !app.compared.isEmpty { Onward(CompareWords.open(app.compared.count), to: .compare) }
            }
        }
    }
}
