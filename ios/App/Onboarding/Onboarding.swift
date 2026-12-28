import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Where your league is and who you are in it, a question at a time: a Sleeper username and then one of its leagues, or a public
/// ESPN league and then your team. It is all the app asks before Week, and Settings opens it again to switch. All of it is one
/// page: what is found comes in under what was typed, and the league that is picked opens there too.
struct Onboarding: View {
    /// Leaves it as it was; nil where there is no league to go back to.
    var close: (() -> Void)?
    @Environment(AppModel.self) private var app
    @State private var provider = Provider.sleeper
    @State private var typed: [Provider: String] = [:]
    /// What there is to pick from, under what was typed.
    @State private var found: Found?
    /// The league picked, by name, while it opens.
    @State private var picked: String?
    @State private var trouble: String?
    @State private var looking: Task<Void, Never>?
    @FocusState private var isTyping: Bool

    private enum Found {
        case leagues([Finder.Found], of: String)
        case teams(EspnFound)
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 0) {
                    head
                    if picked == nil {
                        ask
                        picks.transition(.opacity.combined(with: .offset(y: 12)))
                    }
                }
                .motion(.move, value: step)
            }
            .background(Ink.page)
            .scrollBounceBehavior(.basedOnSize)
            .scrollDismissesKeyboard(.interactively)
            // Over the keyboard, which is up from the start.
            .safeAreaBar(edge: .bottom, spacing: 0) { if found == nil, picked == nil { go } }
            .modifier(BehindKeyboard())
            // The page says it larger.
            .navigationTitle("Find Your League")
            .toolbar(removing: .title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if let close { ToolbarItem(placement: .topBarLeading) { Button(action: close) { Label("Close", icon: .close) } } }
            }
        }
        .modifier(BehindKeyboard())
        .onAppear { isTyping = true }
        .task { await app.readAhead() }
        .onDisappear { looking?.cancel() }
        .onChange(of: provider) { reset() }
    }

    // ---------- What it asks ----------

    private var isEspn: Bool { provider == .espn }

    private enum Step { case asking, looking, picking, opening }
    private var step: Step { picked != nil ? .opening : found != nil ? .picking : looking != nil ? .looking : .asking }
    private var stage: League.Stage { app.league?.stage ?? .closed }

    private var icon: Icon {
        switch step {
        case .asking: .league
        case .looking: isEspn ? .search : .account
        case .picking: isEspn ? .team : .league
        case .opening: stage.icon
        }
    }
    private var title: String { step == .picking ? isEspn ? "Pick Your Team" : "Pick a League" : picked ?? "Find Your League" }
    private var line: String {
        switch step {
        case .asking: isEspn ? "Paste your ESPN league’s address or ID." : "Enter your Sleeper username."
        case .looking: isEspn ? "Reading your league" : "Looking for \(Finder.name(typed[provider] ?? ""))"
        case .picking: isEspn ? "Which one is yours?" : "You’re in more than one this season."
        case .opening: stage.words
        }
    }

    private var head: some View {
        VStack(alignment: .leading, spacing: 4) {
            LoadingTile(icon, isBusy: step == .looking || step == .opening).padding(.bottom, 12)
            Text(title).textRole(.hero).foregroundStyle(Ink.words).contentTransition(.opacity).accessibilityAddTraits(.isHeader)
            Text(line).textRole(.body).foregroundStyle(Ink.detail).contentTransition(.opacity).motion(.fade, value: line)
        }
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, Card.margin + 6)
        .padding(.top, 8)
        .padding(.bottom, 20)
    }

    private var ask: some View {
        VStack(alignment: .leading, spacing: 12) {
            Segments("Where your league is", selection: $provider, options: [(.sleeper, "Sleeper"), (.espn, "ESPN")])
            TextField(isEspn ? "ESPN league ID" : "Sleeper username", text: text, prompt: Text(isEspn ? "League address or ID" : "Username"))
                .accessibilityLabel(isEspn ? "ESPN league ID" : "Sleeper username")
                .textRole(.body)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .keyboardType(isEspn ? .webSearch : .default)
                .submitLabel(.search)
                .focused($isTyping)
                .onSubmit(find)
                .padding(.horizontal, 18)
                .padding(.vertical, 12)
                .frame(minHeight: 52)
                .ground(.panel, in: RoundedRectangle(cornerRadius: 26, style: .continuous))
            if let trouble { Banner(trouble, icon: .alert, urgent: true) }
            if isEspn, trouble == nil {
                Text("The league has to be public. A league manager can change that in ESPN’s League Settings.").detailed()
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 18)
            }
        }
        .onPage()
        .motion(.fade, value: trouble)
    }

    private var go: some View {
        Button(action: find) {
            Text(looking != nil ? "Looking" : isEspn ? "Find League" : "Find Leagues")
        }
        .contentAction(main: true, wide: true)
        .accessibilityIdentifier("find")
        .padding(.horizontal, Card.margin)
        .padding(.vertical, 10)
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
        guard looking == nil else { return }
        guard isReady else {
            trouble = isEspn ? "Type your league’s address or ID first." : "Type your username first."
            isTyping = true
            Feel.error.play()
            return
        }
        (found, trouble) = (nil, nil)
        let (provider, typed) = (provider, typed[provider] ?? "")
        looking = Task {
            do {
                let found = try await look(for: typed, on: provider)
                if Task.isCancelled { return }
                self.found = found
                isTyping = false
                if found != nil { AccessibilityNotification.ScreenChanged().post() }
            } catch {
                // Cancelled, it was for something typed before.
                if Task.isCancelled { return }
                trouble = error.localizedDescription
                Feel.error.play()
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
            open(LoadArg(username: name, leagueId: LeagueID(leagues[0].id)), named: leagues[0].name)
            return nil
        }
        return .leagues(leagues, of: name)
    }

    private func open(_ league: LoadArg, named name: String) {
        // From Settings, Week is there to open it on.
        if let close { close() } else { picked = name }
        app.choose(league, arriving: close == nil)
    }

    // ---------- What it found ----------

    @ViewBuilder private var picks: some View {
        switch found {
        case .leagues(let leagues, let username): pick(leagues, of: username)
        case .teams(let league): pick(in: league)
        case nil: EmptyView()
        }
    }

    private func pick(_ leagues: [Finder.Found], of username: String) -> some View {
        Panel {
            Lines(leagues) { league in
                Choice(id: league.id, name: league.name, detail: "\(league.teams) teams") { open(LoadArg(username: username, leagueId: LeagueID(league.id)), named: league.name) }
            }
        }
    }

    @ViewBuilder private func pick(in league: EspnFound) -> some View {
        if let next = league.renews {
            Banner("These are \(league.season)’s teams. The league moves to \(next) once it renews on ESPN.", icon: .info).onPage()
        }
        Panel(league.league) {
            Text(league.season)
        } content: {
            Lines(league.teams) { team in
                Choice(id: team.id.rawValue, name: team.name, detail: team.owner, logo: team.logo) { open(LoadArg(provider: .espn, leagueId: league.id, teamId: team.id), named: league.league) }
            }
        }
    }
}

private struct Choice: View {
    let id: String
    let name: String
    let detail: String
    var logo: String?
    let pick: () -> Void

    var body: some View {
        Button(action: pick) {
            ListRow(name, detail: detail) {
                CrestPicture(logo.flatMap { URL(string: $0) }, name: name, id: id)
            } figures: {
                IconImage(.forward, size: 18).foregroundStyle(Ink.detail)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.row)
        .accessibilityLabel(Spoken.sentence([name, detail]))
        .accessibilityIdentifier("pick \(name)")
    }
}

/// The page's colour to the screen's edges, under the keyboard too, whose corners are round.
private struct BehindKeyboard: ViewModifier {
    func body(content: Content) -> some View { content.background { Rectangle().fill(Ink.page).ignoresSafeArea() } }
}
