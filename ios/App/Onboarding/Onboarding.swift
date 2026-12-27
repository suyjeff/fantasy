import Design
import Screens
import Slices
import SwiftUI

/// Where your league is and who you are in it, a question at a time: a Sleeper username and then one of its leagues, or a public
/// ESPN league and then your team. It is all the app asks before Week, and Settings opens it again to switch.
struct Onboarding: View {
    /// Leaves it as it was; nil where there is no league to go back to.
    var close: (() -> Void)?
    @Environment(AppModel.self) private var app
    @State private var provider = Provider.sleeper
    @State private var typed: [Provider: String] = [:]
    /// What there is to pick from, on the page after.
    @State private var found: Found?
    @State private var isPicking = false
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
                    head
                    ask
                }
            }
            .scrollBounceBehavior(.basedOnSize)
            .scrollDismissesKeyboard(.interactively)
            .background(Ink.page)
            // The page says it larger. The next one's way back has it from here.
            .navigationTitle("Find Your League")
            .toolbar(removing: .title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if let close { ToolbarItem(placement: .topBarLeading) { Button(action: close) { Label("Close", icon: .close) } } }
                #if TEST_LEAGUES
                ToolbarItem(placement: .topBarTrailing) { Button { timing = true } label: { Label("Speed Test", icon: .timer) } }
                #endif
            }
            .navigationDestination(isPresented: $isPicking) { picks }
            #if TEST_LEAGUES
            .fullScreenCover(isPresented: $timing) { TimingsScreen(close: { timing = false }) }
            #endif
        }
        .onAppear { isTyping = true }
        .onDisappear { looking?.cancel() }
        .onChange(of: provider) { reset() }
    }

    // ---------- What it asks ----------

    private var isEspn: Bool { provider == .espn }

    /// As an `EmptyState` is, at the top of a page that goes on.
    private var head: some View {
        VStack(spacing: 6) {
            IconImage(.league, size: 32).foregroundStyle(Ink.accent)
                .frame(width: 72, height: 72)
                .background(Ink.accentFill, in: .rect(cornerRadius: 24, style: .continuous))
                .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
                .padding(.bottom, 8)
            Text("Find Your League").textRole(.banner).foregroundStyle(Ink.words).accessibilityAddTraits(.isHeader)
            Text(isEspn ? "Paste your league’s address from fantasy.espn.com, or its ID." : "The username on your Sleeper profile. No password needed.")
                .textRole(.prose).foregroundStyle(Ink.detail)
        }
        .fixedSize(horizontal: false, vertical: true)
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
        .padding(.horizontal, 32)
        .padding(.top, 8)
        .padding(.bottom, 20)
    }

    private var ask: some View {
        VStack(alignment: .leading, spacing: 12) {
            Segments("Where your league is", selection: $provider, options: [(.sleeper, "Sleeper"), (.espn, "ESPN")])
            TextField(isEspn ? "ESPN league ID" : "Sleeper username", text: text)
                .textRole(.name)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .textContentType(isEspn ? nil : .username)
                .keyboardType(isEspn ? .webSearch : .default)
                .submitLabel(.search)
                .focused($isTyping)
                .onSubmit(find)
                .padding(.horizontal, 18)
                .padding(.vertical, 12)
                .frame(minHeight: 52)
                .ground(.panel, in: RoundedRectangle(cornerRadius: 26, style: .continuous))
            if let trouble { Banner(trouble, icon: .alert, urgent: true) }
            Button(action: find) {
                HStack(spacing: 8) {
                    if looking != nil { ProgressView() }
                    Text(looking != nil ? "Looking" : isEspn ? "Find League" : "Find Leagues")
                }
            }
            .contentAction(main: true, wide: true)
            .disabled(looking != nil || !isReady)
            .accessibilityIdentifier("find")
            if isEspn {
                Text("Only public leagues work. A league manager can make yours public in ESPN’s League Settings.").detailed()
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 18)
            }
        }
        .onPage()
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
        (looking, found, trouble, isPicking) = (nil, nil, nil, false)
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
                isPicking = found != nil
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

    private var picks: some View {
        ScrollView {
            VStack(spacing: 0) {
                switch found {
                case .leagues(let leagues, let username): pick(leagues, of: username)
                case .teams(let league): pick(in: league)
                case nil: EmptyView()
                }
            }
            .padding(.top, 8)
        }
        .background(Ink.page)
        .navigationTitle(isEspn ? "Pick Your Team" : "Pick a League")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func pick(_ leagues: [Finder.Found], of username: String) -> some View {
        Panel {
            Lines(leagues) { league in
                Choice(id: league.id, name: league.name, detail: "\(league.teams) teams") { open(LoadArg(username: username, leagueId: LeagueID(league.id))) }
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
                Choice(id: team.id.rawValue, name: team.name, detail: team.owner, logo: team.logo) { open(LoadArg(provider: .espn, leagueId: league.id, teamId: team.id)) }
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
