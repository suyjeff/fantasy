import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Which league, how it is priced, and what is kept on this phone. All of it works with a league that didn't open, which is
/// when it is needed most.
struct SettingsTray: View {
    let league: League
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var open
    @State private var switching = false
    @State private var asking = false
    #if TEST_LEAGUES
    @State private var timing = false
    #endif

    var body: some View {
        TrayPage(SettingsWords.title, shows: .settings) {
            if let asked = league.asked {
                account(asked)
                Forecast(asked: asked, settings: league.settings)
            }
            Panel("Notifications") {
                Toggle("Power Rank Is In", isOn: Binding { app.tellsReveal } set: { on in Task { await app.tellReveal(on) } })
                    .textRole(.rowName)
                    // A toggle is a labelled content too, and the page's style would hang it off its name's baseline.
                    .labeledContentStyle(.automatic)
                    .frame(minHeight: 44)
                Text(app.refused ? "Notifications are off for CeeEmCee in iOS Settings." : "When the week's ranking drops, usually Tuesday at 6 AM Eastern.").detailed()
                if app.refused, let settings = URL(string: UIApplication.openNotificationSettingsURLString) { Button("Open iOS Settings") { open(settings) }.contentAction() }
            }
            Panel { Onward("How It Works", to: .method) }
            kept
            #if TEST_LEAGUES
            Panel { Button("Speed Test") { timing = true }.contentAction() }
            #endif
        }
        .labeledContentStyle(.figure)
        .fullScreenCover(isPresented: $switching) { Onboarding { switching = false }.environment(app) }
        #if TEST_LEAGUES
        .fullScreenCover(isPresented: $timing) { TimingsScreen(close: { timing = false }) }
        #endif
    }

    private func account(_ asked: LoadArg) -> some View {
        let account = SettingsWords.account(asked)
        let (leagues, seasons) = (SettingsWords.leagues(asked, league.settings), SettingsWords.seasons(asked, league.settings))
        return Panel("League") {
            LabeledContent(account.label, value: account.value)
            if !leagues.isEmpty {
                Setting("League") { OptionMenu("League", selection: app.choice(of: leagues), options: leagues.map { .init($0.id, $0.name) }, plain: true) }
            }
            if !seasons.isEmpty {
                Setting("Season") { OptionMenu("Season", selection: app.choice(of: seasons), options: seasons.map { .init($0.id, $0.name) }, plain: true) }
            }
            Button(asked.provider == .espn ? "Switch League" : "Switch User") { switching = true }.contentAction()
        }
    }

    private var kept: some View {
        Panel("On This iPhone") {
            LabeledContent("Last updated", value: league.week?.at.formatted(.dateTime.month(.abbreviated).day().hour().minute()) ?? "Not yet")
            Beside(spacing: 8) {
                Button(league.refreshing ? "Updating" : "Update Now") { Task { await league.retry() } }.contentAction().disabled(league.refreshing)
                Button("Clear Cache") { app.clearCache() }.contentAction()
            }
            Text("Clear Cache reads the league again from the start. Start Over also forgets your league, your reads and your trade grades.").detailed()
            Button("Start Over", role: .destructive) { asking = true }
                .contentAction()
                .tint(Color.ink(.down))
                .confirmationDialog("Start over?", isPresented: $asking, titleVisibility: .visible) {
                    Button("Clear Everything", role: .destructive) { app.startOver() }
                } message: {
                    Text("Your league, your reads and your trade grades go from this iPhone. Nothing changes on Sleeper or ESPN.")
                }
        }
    }
}

/// How trades and waivers are priced.
private struct Forecast: View {
    let asked: LoadArg
    let settings: SettingsSlice?
    @Environment(AppModel.self) private var app
    /// Where the slider is while a finger is on it. The league is read again only once it lets go.
    @State private var sliding: Double?
    @State private var isHeld = false

    var body: some View {
        if let settings {
            let horizon = asked.horizon ?? settings.horizon
            Panel("Forecast") {
                Setting("Horizon") {
                    OptionMenu(
                        "Horizon", selection: Binding { horizon } set: { if $0 != horizon { app.price(asked.over($0)) } },
                        options: settings.horizons.map { .init($0.key, $0.label, detail: SettingsWords.horizon($0.key)) }, plain: true)
                }
                Text(SettingsWords.ahead(settings.weeksAhead)).detailed()
                if horizon == .playoffs { weight(asked.playoffWeight ?? settings.playoffWeight) }
            }
        }
    }

    @ViewBuilder private func weight(_ now: Double) -> some View {
        let shown = sliding ?? now
        LabeledContent("Playoff weight", value: SettingsWords.weight(shown)).accessibilityHidden(true)
        Slider(value: Binding { shown } set: { sliding = $0 }, in: 0...SettingsWords.weights.most, step: SettingsWords.weights.step) {
            Text("Playoff weight")
        } onEditingChanged: { held in
            isHeld = held
            if !held { settle(now) }
        }
        // VoiceOver moves it without ever holding it.
        .task(id: sliding) {
            guard sliding != nil, !isHeld, (try? await Task.sleep(for: .seconds(1))) != nil else { return }
            if !isHeld { settle(now) }
        }
        .frame(minHeight: 44)
        .accessibilityValue(SettingsWords.spoken(weight: shown))
        .sensoryFeedback(.tick, trigger: shown)
        Text("How much each fantasy playoff week counts. A regular week is 1×.").detailed()
    }
    private func settle(_ now: Double) {
        guard let new = sliding else { return }
        sliding = nil
        if new != now { app.price(asked.weighing(new)) }
    }
}

/// A name, and its control at the end of the line.
private struct Setting<Control: View>: View {
    private let name: String
    private let control: Control
    @Environment(\.dynamicTypeSize) private var size

    init(_ name: String, @ViewBuilder control: () -> Control) {
        self.name = name
        self.control = control()
    }

    var body: some View {
        Beside {
            // The control says it too.
            Text(name).textRole(.rowName).accessibilityHidden(true)
            if !size.isAccessibilitySize { Spacer(minLength: 0) }
            control
        }
        .frame(minHeight: 44)
    }
}
