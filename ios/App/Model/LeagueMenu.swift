import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Your avatar, leading on every tab's root: which league this is, and the way to another.
struct LeagueMenu: ToolbarContent {
    var body: some ToolbarContent {
        ToolbarItem(placement: .topBarLeading) { LeagueButton() }
    }
}

private struct LeagueButton: View {
    @Environment(AppModel.self) private var app
    #if TEST_LEAGUES
    @State private var timing = false
    #endif

    var body: some View {
        Menu {
            Section(app.league?.week?.slice.league ?? app.league?.about?.league ?? "League") {
                Button("Change League") { app.leave() }
                #if TEST_LEAGUES
                Button("Speed Test") { timing = true }
                #endif
            }
        } label: {
            Group {
                if let me = app.me { Crest(team: me, size: 30) } else { Image(systemName: "person.crop.circle") }
            }
            .frame(minWidth: 44, minHeight: 44)
        }
        .accessibilityLabel("League")
        #if TEST_LEAGUES
        .fullScreenCover(isPresented: $timing) { TimingsScreen(close: { timing = false }) }
        #endif
    }
}
