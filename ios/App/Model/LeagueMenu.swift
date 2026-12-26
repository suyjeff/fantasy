import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Your avatar, leading on every tab's root: which league this is, the way to another or to an earlier season, and Settings.
struct LeagueMenu: ToolbarContent {
    var body: some ToolbarContent {
        // The picture is the button: glass round it would be a second circle.
        ToolbarItem(placement: .topBarLeading) { LeagueButton() }.sharedBackgroundVisibility(.hidden)
    }
}

private struct LeagueButton: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        Menu {
            if let league = app.league, let asked = league.asked {
                let (leagues, seasons) = (SettingsWords.leagues(asked, league.settings), SettingsWords.seasons(asked, league.settings))
                if !leagues.isEmpty {
                    Picker("League", selection: app.choice(of: leagues)) { ForEach(leagues) { Text($0.name).tag($0.id) } }.pickerStyle(.inline)
                }
                if !seasons.isEmpty {
                    Picker("Season", selection: app.choice(of: seasons)) { ForEach(seasons) { Text($0.name).tag($0.id) } }.pickerStyle(.menu)
                }
            }
            Section(app.league?.settings?.league ?? app.league?.about?.league ?? "League") {
                Button { app.trail.open(.settings) } label: { Label(SettingsWords.title, icon: .settings) }
            }
        } label: {
            Group {
                if let me = app.me { Crest(team: me, size: 36) } else { IconImage(.account, size: 28) }
            }
            .frame(minWidth: 44, minHeight: 44)
        }
        .accessibilityLabel("League")
    }
}

extension AppModel {
    /// The open one of these, and opening another.
    func choice(of choices: [SettingsWords.Choice]) -> Binding<String> {
        Binding { choices.first { $0.isOpen }?.id ?? "" } set: { id in
            guard let picked = choices.first(where: { $0.id == id }), !picked.isOpen else { return }
            self.choose(picked.opens)
        }
    }
}
