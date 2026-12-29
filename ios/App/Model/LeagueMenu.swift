import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Your team's picture, at the end of Week's title: it opens Settings, and held, another of your leagues.
struct LeagueButton: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        Menu {
            Picker("League", selection: app.openLeague) { ForEach(app.leagues.all) { Label($0.title, icon: .league).tag($0.id) } }.pickerStyle(.inline)
            Button { app.isAdding = true } label: { Label("Add League", icon: .add) }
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
    /// The open one of the app's leagues, and opening another.
    var openLeague: Binding<String> {
        Binding { self.leagues.openID ?? "" } set: { id in
            guard id != self.leagues.openID, let league = self.leagues.all.first(where: { $0.id == id }) else { return }
            self.choose(league.arg)
        }
    }
    /// The open one of these, and opening another.
    func choice(of choices: [SettingsWords.Choice]) -> Binding<String> {
        Binding { choices.first { $0.isOpen }?.id ?? "" } set: { id in
            guard let picked = choices.first(where: { $0.id == id }), !picked.isOpen else { return }
            self.choose(picked.opens)
        }
    }
}
