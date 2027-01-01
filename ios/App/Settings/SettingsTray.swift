import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// How the app looks, which league it is on, how that is priced, and what is kept on this phone. All of it works with a league
/// that didn't open, which is when it is needed most.
struct SettingsTray: View {
    let league: League
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var open
    @State private var adding = false
    @State private var asking = false
    #if TEST_LEAGUES
    @State private var timing = false
    #endif

    var body: some View {
        TrayPage(SettingsWords.title, shows: .settings) {
            Panel("Theme") { Text(app.theme.name) } content: { ThemePicker() }
            IconPicker()
            leagues
            if let asked = league.asked { history(asked) }
            notifications
            if let asked = league.asked, let settings = league.settings { Forecast(asked: asked, settings: settings) }
            Onward("How It Works", detail: "Projections, player values and odds", to: .method)
            saved
            #if TEST_LEAGUES
            Button("Speed Test") { timing = true }.contentAction(wide: true).onPage()
            #endif
        }
        .flatActions()
        .fullScreenCover(isPresented: $adding) { Onboarding { adding = false }.environment(app) }
        #if TEST_LEAGUES
        .fullScreenCover(isPresented: $timing) { TimingsScreen(close: { timing = false }) }
        #endif
    }

    /// The leagues in the app, the open one with a check. Another opens with a tap.
    private var leagues: some View {
        Panel("Leagues") {
            Lines(app.leagues.all) { saved in
                let isOpen = saved.id == app.leagues.openID
                HStack(spacing: 4) {
                    Button { app.openLeague.wrappedValue = saved.id } label: {
                        ListRow(saved.title, detail: saved.from) {
                            CrestPicture(nil, name: saved.title, id: saved.id)
                        } figures: {
                            if isOpen { CheckMark(isOn: true) }
                        }
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.row)
                    .accessibilityLabel(Spoken.sentence([saved.title, saved.from]))
                    .accessibilityAddTraits(isOpen ? .isSelected : [])
                    .accessibilityIdentifier("league \(saved.title)")
                    if !isOpen {
                        Button { app.remove(saved) } label: {
                            IconImage(.close, size: 18).foregroundStyle(Ink.detail).frame(width: 44, height: 44).contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .padding(.trailing, -13)
                        .accessibilityLabel("Remove \(saved.title)")
                    }
                }
            }
            .motion(.move, value: app.leagues)
            Button { adding = true } label: { Label("Add League", icon: .add) }.contentAction(wide: true).padding(.top, 16)
        }
    }

    /// The open league's seasons. In an earlier one of them you may have been in several leagues, and this one has no name there.
    @ViewBuilder private func history(_ asked: LoadArg) -> some View {
        let seasons = SettingsWords.seasons(asked, league.settings)
        let leagues = asked.season == nil ? [] : SettingsWords.leagues(asked, league.settings)
        if !seasons.isEmpty || asked.provider != .espn {
            Panel("History") {
                VStack(alignment: .leading, spacing: 0) {
                    if !seasons.isEmpty {
                        Setting("Season") { OptionMenu("Season", selection: app.choice(of: seasons), options: seasons.map { .init($0.id, $0.name) }, look: .value) }
                    }
                    if !leagues.isEmpty {
                        Setting("League") { OptionMenu("League", selection: app.choice(of: leagues), options: leagues.map { .init($0.id, $0.name) }, look: .value) }
                    }
                    // ESPN has no way back to the seasons before.
                    if asked.provider != .espn {
                        Opens(.champions, said: "Past Champions") {
                            Setting("Past Champions") { IconImage(.forward, size: 18).foregroundStyle(Ink.detail) }
                        }
                    }
                }
                // Its last row has its own room under it.
                .padding(.bottom, -8)
            }
        }
    }

    private var notifications: some View {
        Panel("Notifications and Sounds") {
            VStack(alignment: .leading, spacing: 16) {
                OnOff("Weekly Power Rank", "Sent when it comes out, usually Tuesday at 6 AM Eastern.", isOn: Binding { app.tellsReveal } set: { on in Task { await app.tellReveal(on) } })
                if app.refused, let settings = URL(string: UIApplication.openNotificationSettingsURLString) {
                    Reasons([Reason("Notifications are off for CeeEmCee in iOS Settings.", .warn)])
                    Button("Open iOS Settings") { open(settings) }.contentAction()
                }
                SoftLine()
                OnOff("Sounds", "Played for taps, choices and results. Silent mode turns them off too.", isOn: Binding { app.sounds } set: { app.sounds = $0 })
            }
            .padding(.top, 6)
        }
    }

    private var saved: some View {
        Panel("Saved Data") {
            ListRow("Last updated", detail: league.week?.at.formatted(.dateTime.month(.abbreviated).day().hour().minute()) ?? "Not yet") {} figures: {
                Button(league.refreshing ? "Updating" : "Update Now") { Task { await league.pull() } }.contentAction().disabled(league.refreshing)
            }
            ListRow("Cache", detail: "Clearing it downloads your league again") {} figures: {
                Button("Clear Cache") { app.clearCache() }.contentAction()
            }
            Button("Erase Everything…", role: .destructive) { asking = true }
                .contentAction(wide: true)
                .padding(.top, 12)
                .confirmationDialog("Erase Everything?", isPresented: $asking, titleVisibility: .visible) {
                    Button("Erase Everything", role: .destructive) { app.startOver() }
                } message: {
                    Text("This removes your leagues, your projections and your trade guesses from this iPhone. Nothing changes on Sleeper or ESPN.")
                }
        }
    }
}

/// The themes as they look, a card's colour on its page: one row, the one in use ringed. Its name is at the card's title.
private struct ThemePicker: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            ForEach(Theme.choices, id: \.self) { theme in
                let isOn = theme == app.theme
                Button { app.theme = theme } label: {
                    swatch(theme)
                        .padding(5)
                        .overlay { if isOn { Circle().strokeBorder(Ink.words, lineWidth: 2.5) } }
                        .frame(maxWidth: 58)
                        .frame(maxWidth: .infinity, minHeight: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.tile)
                .accessibilityLabel(theme.name)
                .accessibilityAddTraits(isOn ? .isSelected : [])
                .accessibilityIdentifier("theme \(theme.name)")
            }
        }
        // The five end at the card's edges, as far as the room between them lets them.
        .padding(.horizontal, -4)
        .feels(.tick, app.theme)
    }

    private func swatch(_ theme: Theme) -> some View {
        VStack(spacing: 0) {
            Rectangle().fill(Ink.hero.color(in: theme))
            Rectangle().fill(Ink.page.color(in: theme))
        }
        .aspectRatio(1, contentMode: .fit)
        .clipShape(.circle)
        .rotationEffect(.degrees(-45))
        .overlay { Circle().strokeBorder(Ink.words.opacity(0.16), lineWidth: 1) }
    }
}

/// Which weeks trades and waivers are priced on.
private struct Forecast: View {
    let asked: LoadArg
    let settings: SettingsSlice
    @Environment(AppModel.self) private var app
    /// Where the slider is while a finger is on it. The league is read again only once it lets go.
    @State private var sliding: Double?
    @State private var isHeld = false

    var body: some View {
        let horizon = asked.horizon ?? settings.horizon
        Panel("Forecast") {
            Setting("Weeks ahead") {
                OptionMenu(
                    "Weeks ahead", selection: Binding { horizon } set: { if $0 != horizon { app.price(asked.over($0)) } },
                    options: settings.horizons.map { .init($0.key, $0.label, detail: SettingsWords.horizon($0.key)) }, look: .value)
            }
            Text(SettingsWords.ahead(settings.weeksAhead)).described()
            if horizon == .playoffs { weight(asked.playoffWeight ?? settings.playoffWeight).padding(.top, 8) }
        }
    }

    @ViewBuilder private func weight(_ now: Double) -> some View {
        let shown = sliding ?? now
        VStack(alignment: .leading, spacing: 0) {
            FigureRow("Playoff weight", SettingsWords.weight(shown)).accessibilityHidden(true)
            ValueSlider(
                "Playoff weight", value: Binding { shown } set: { sliding = $0 }, in: 0...SettingsWords.weights.most, step: SettingsWords.weights.step, said: SettingsWords.spoken(weight: shown)
            ) { held in
                isHeld = held
                if !held { settle(now) }
            }
            // VoiceOver moves it without ever holding it.
            .task(id: sliding) {
                guard sliding != nil, !isHeld, (try? await Task.sleep(for: .seconds(1))) != nil else { return }
                if !isHeld { settle(now) }
            }
            .feels(.tick, shown)
            Text("How much each fantasy playoff week counts. A regular week is 1×.").described()
        }
    }
    private func settle(_ now: Double) {
        guard let new = sliding else { return }
        sliding = nil
        if new != now { app.price(asked.weighing(new)) }
    }
}

/// Something that is on or off, and what it does.
private struct OnOff: View {
    let name: String
    let detail: String
    @Binding var isOn: Bool

    init(_ name: String, _ detail: String, isOn: Binding<Bool>) { (self.name, self.detail, _isOn) = (name, detail, isOn) }

    var body: some View {
        Switch(isOn: $isOn) {
            VStack(alignment: .leading, spacing: 3) {
                Text(name).textRole(.body)
                Text(detail).described()
            }
            .fixedSize(horizontal: false, vertical: true)
        }
    }
}

/// A name, and at the end of the line its control or what it is set to. All are one height, so that they stand evenly down a card.
private struct Setting<Control: View>: View {
    private let name: String
    private let control: Control
    @Environment(\.dynamicTypeSize) private var size

    init(_ name: String, @ViewBuilder control: () -> Control) {
        self.name = name
        self.control = control()
    }

    var body: some View {
        Beside(spacing: 12) {
            // The control says it too.
            Text(name).textRole(.body).fixedSize().accessibilityHidden(true)
            if !size.isAccessibilitySize { Spacer(minLength: 0) }
            control
        }
        .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
    }
}

extension View {
    /// A sentence or two about a setting, whose lines stand further apart than a row's second line does.
    fileprivate func described() -> some View { detailed().lineSpacing(3).fixedSize(horizontal: false, vertical: true) }
}
