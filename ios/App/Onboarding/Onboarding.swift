import Design
import Screens
import Slices
import SwiftUI

/// Where your league is and who you are in it: a Sleeper username and one of its leagues, or a public ESPN league and a team.
/// It is all the app asks before Week, and Settings opens it again to switch.
struct Onboarding: View {
    /// Leaves it as it was; nil where there is no league to go back to.
    var close: (() -> Void)?
    @Environment(AppModel.self) private var app
    @State private var provider = Provider.sleeper
    @State private var typed: [Provider: String] = [:]
    @State private var found: Found?
    @State private var trouble: String?
    @State private var looking: Task<Void, Never>?
    @FocusState private var isTyping: Bool
    #if TEST_LEAGUES
    @State private var timing = false
    #endif

    private enum Found {
        case leagues([Finder.Found], of: String)
        case teams(EspnFound)
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 0) {
                    ask
                    switch found {
                    case .leagues(let leagues, let username): pick(leagues, of: username)
                    case .teams(let league): pick(in: league)
                    case nil: EmptyView()
                    }
                }
            }
            .scrollDismissesKeyboard(.interactively)
            .background(Color.panel)
            .navigationTitle("Find Your League")
            .toolbar {
                if let close { ToolbarItem(placement: .topBarLeading) { Button(action: close) { Label("Close", icon: .close) } } }
                #if TEST_LEAGUES
                ToolbarItem(placement: .topBarTrailing) { Button { timing = true } label: { Label("Speed Test", icon: .timer) } }
                #endif
            }
            #if TEST_LEAGUES
            .fullScreenCover(isPresented: $timing) { TimingsScreen(close: { timing = false }) }
            #endif
        }
        .onAppear { isTyping = true }
        .onDisappear { looking?.cancel() }
        .onChange(of: provider) { reset() }
    }

    // ---------- What it asks ----------

    private var ask: some View {
        VStack(alignment: .leading, spacing: 14) {
            Picker("Where your league is", selection: $provider) {
                Text("Sleeper").tag(Provider.sleeper)
                Text("ESPN").tag(Provider.espn)
            }
            .pickerStyle(.segmented)
            Text(provider == .espn ? "Paste your league's address from fantasy.espn.com, or its ID." : "The username on your Sleeper profile. No password needed.")
                .detailed()
            TextField(provider == .espn ? "ESPN league ID" : "Sleeper username", text: text)
                .textRole(.rowName)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .textContentType(provider == .espn ? nil : .username)
                .keyboardType(provider == .espn ? .webSearch : .default)
                .submitLabel(.search)
                .focused($isTyping)
                .onSubmit(find)
                .frame(minHeight: 28)
                .tiled()
                .fixedSize(horizontal: false, vertical: true)
            if let trouble { Text(trouble).textRole(.rowDetail).toned(.neg).fixedSize(horizontal: false, vertical: true) }
            Button(action: find) {
                HStack(spacing: 8) {
                    if looking != nil { ProgressView() }
                    Text(looking == nil ? (provider == .espn ? "Find League" : "Find Leagues") : "Looking")
                }
                .frame(maxWidth: .infinity, minHeight: 32)
            }
            .prominentAction()
            .disabled(looking != nil || !isReady)
            // Its colours are ContrastTests' to hold: the audit measures the glass's highlights.
            .accessibilityIdentifier("glass-find")
            if provider == .espn {
                Text("Only leagues that anyone can view work. A league manager can turn that on in ESPN's League Settings.").detailed()
            }
        }
        .padding(16)
        .motion(.fade, value: trouble)
    }

    /// What was found goes when what was typed does.
    private var text: Binding<String> {
        Binding { typed[provider] ?? "" } set: { new in
            guard new != typed[provider] ?? "" else { return }
            typed[provider] = new
            reset()
        }
    }
    private var isReady: Bool { !Finder.name(typed[provider] ?? "").isEmpty }

    private func reset() {
        looking?.cancel()
        (looking, found, trouble) = (nil, nil, nil)
    }

    private func find() {
        guard isReady, looking == nil else { return }
        (found, trouble) = (nil, nil)
        let (provider, typed) = (provider, typed[provider] ?? "")
        looking = Task {
            do {
                let found = try await look(for: typed, on: provider)
                if Task.isCancelled { return }
                self.found = found
                isTyping = false
                AccessibilityNotification.ScreenChanged().post()
            } catch {
                // Cancelled, it was for something typed before.
                if Task.isCancelled { return }
                trouble = error.localizedDescription
                AccessibilityNotification.Announcement(error.localizedDescription).post()
            }
            looking = nil
        }
    }

    private func look(for typed: String, on provider: Provider) async throws -> Found? {
        if provider == .espn {
            guard let id = Finder.espn(typed) else { throw Finder.Problem.notAnID }
            return .teams(try await app.findEspn(id))
        }
        let name = Finder.name(typed)
        let leagues = try await app.leagues(of: name)
        // One is no choice.
        if leagues.count == 1, !Task.isCancelled {
            open(LoadArg(username: name, leagueId: LeagueID(leagues[0].id)))
            return nil
        }
        return .leagues(leagues, of: name)
    }

    private func open(_ league: LoadArg) {
        close?()
        app.choose(league)
    }

    // ---------- What it found ----------

    private func pick(_ leagues: [Finder.Found], of username: String) -> some View {
        Panel("Pick a League") {
            Lines(leagues) { league in
                Choice(name: league.name, detail: "\(league.teams) teams") { open(LoadArg(username: username, leagueId: LeagueID(league.id))) }
            }
        }
    }

    private func pick(in league: EspnFound) -> some View {
        Panel("Pick Your Team") {
            Text("\(league.league), \(league.season)").detailed()
            if let next = league.renews { Text("These are \(league.season)'s teams. The league moves to \(next) once it renews on ESPN.").textRole(.rowDetail) }
            Lines(league.teams) { team in
                Choice(name: team.name, detail: team.owner, logo: team.logo) { open(LoadArg(provider: .espn, leagueId: league.id, teamId: team.id)) }
            }
        }
    }
}

private struct Choice: View {
    let name: String
    let detail: String
    var logo: String?
    let pick: () -> Void

    var body: some View {
        Button(action: pick) {
            HStack(spacing: 10) {
                Avatar(logo.flatMap { URL(string: $0) }, name: name, size: 36)
                VStack(alignment: .leading, spacing: 2) {
                    Text(name).textRole(.rowName).multilineTextAlignment(.leading)
                    Text(detail).detailed()
                }
                Spacer(minLength: 8)
                IconImage(.forward, size: 18).foregroundStyle(Color.ink(.detail))
            }
            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.row)
        .accessibilityLabel(Spoken.sentence([name, detail]))
        .accessibilityIdentifier("pick \(name)")
    }
}
