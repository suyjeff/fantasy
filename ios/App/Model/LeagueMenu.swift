import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Your team's picture and a menu's arrow, leading on every tab's root: which league this is, the way to another or to an earlier season, and Settings.
struct LeagueMenu: ToolbarContent {
    var body: some ToolbarContent {
        ToolbarItem(placement: .topBarLeading) { LeagueButton() }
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
            // The arrow says it opens a menu. The glass round both starts at the margin the page's words do.
            HStack(spacing: 2) {
                if let me = app.me { Crest(team: me, size: 28) } else { IconImage(.account, size: 24) }
                IconImage(.choose, size: 14).foregroundStyle(Color.ink(.detail))
            }
            .frame(minHeight: 44)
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
