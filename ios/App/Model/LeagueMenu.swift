import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Your team's picture, at the end of Week's title: it opens Settings, and held, another league or an earlier season.
struct LeagueButton: View {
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
            Button { app.trail.open(.settings) } label: { Label(SettingsWords.title, icon: .settings) }
        } label: {
            Group {
                if let me = app.me { Crest(team: me) } else { IconImage(.account, size: 28).foregroundStyle(Ink.accent) }
            }
            .frame(minWidth: 44, minHeight: 44, alignment: .trailing)
            .contentShape(Rectangle())
        } primaryAction: {
            app.trail.open(.settings)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("League and settings")
        .accessibilityIdentifier("League")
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
