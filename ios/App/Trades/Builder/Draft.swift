import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Where the builder grows out of when it is over the tab bar.
enum BuilderSource {
    static let id = "builder"
}

/// The trade you left half built, over the tab bar: what it is, and what it brings you at the end.
struct DraftAccessory: View {
    let deal: DealArg
    let league: League
    @State private var parts: [String] = []
    @Environment(AppModel.self) private var app

    var body: some View {
        let gain = parts.count > 1 ? parts.last : nil
        Button { app.build() } label: {
            HStack(spacing: 10) {
                IconImage(.trades, size: 20)
                Text(parts.first ?? "Unfinished trade").textRole(.compact).lineLimit(1)
                Spacer(minLength: 0)
                if let gain { Text(gain).textRole(.detailFigure, weight: .medium).lineLimit(1).fixedSize() }
            }
            .padding(.horizontal, 14)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
        .accessibilityLabel(Spoken.sentence(["Trade builder"] + parts.map { Spoken.figure($0).replacing("pts/wk", with: "points a week") }))
        .accessibilityIdentifier("draft")
        .task(id: league.round) { await read() }
        .onChange(of: deal) { Task { await read() } }
    }

    private func read() async { if let slice = try? await league.ask(.deal, PriceArg(deal)) { parts = slice.summaryParts } }
}

/// The way into the builder, floating over the tab's lists. A trade left half built is over the tab bar instead, unless your
/// score has that place: then this goes back to it.
struct BuildButton: View {
    let live: Bool
    @Environment(AppModel.self) private var app

    var body: some View {
        if app.me != nil, app.deal == nil || live {
            Button { app.build() } label: {
                Label { Text(app.deal == nil ? "Build a Trade" : "Resume Trade") } icon: { IconImage(app.deal == nil ? .add : .edit, size: 28) }
            }
            .floatingAction()
            .dynamicTypeSize(...DynamicTypeSize.large)
            .padding(.trailing, Card.margin)
            .padding(.bottom, Card.gap)
            .accessibilityIdentifier("build")
        }
    }
}
