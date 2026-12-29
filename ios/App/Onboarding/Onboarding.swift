import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// Where your league is and who you are in it, a page at a time: a Sleeper username and then as many of its leagues as you want in
/// the app, or a public ESPN league and then your team. It is all the app asks before Week, and Settings opens it again to add
/// another league. The league picked opens on the page it was picked on.
struct Onboarding: View {
    /// Leaves it as it was; nil where there is no league to go back to.
    var close: (() -> Void)?
    @Environment(AppModel.self) private var app
    @State private var provider = Provider.sleeper
    @State private var typed: [Provider: String] = [:]
    /// What there is to pick from, which is the second page.
    @State private var found: Found?
    /// The leagues with a check, by their numbers.
    @State private var checked: Set<String> = []
    /// The league that is opening, by name.
    @State private var opening: String?
    @State private var trouble: String?
    @State private var looking: Task<Void, Never>?
    @FocusState private var isTyping: Bool

    private enum Found {
        case leagues([Finder.Found], of: String)
        case teams(EspnFound)
    }

    var body: some View {
        NavigationStack {
            page {
                head
                if opening == nil { ask }
            } foot: {
                if opening == nil { go }
            }
            .navigationTitle("Find Your League")
            .toolbar {
                if let close { ToolbarItem(placement: .topBarLeading) { Button(action: close) { Label("Close", icon: .close) }.tint(.primary) } }
            }
            .navigationDestination(isPresented: Binding { found != nil } set: { if !$0 { found = nil } }) { picking }
        }
        .modifier(BehindKeyboard())
        .onAppear {
            if let user = app.league?.asked?.username { typed[.sleeper] = typed[.sleeper] ?? user }
            isTyping = true
        }
        .task { await app.readAhead() }
        .onDisappear { looking?.cancel() }
        .onChange(of: provider) { reset() }
    }

    /// Both pages: what they say at the top of what scrolls, and what goes on from there at the bottom, over the keyboard.
    private func page(@ViewBuilder _ content: () -> some View, @ViewBuilder foot: () -> some View) -> some View {
        ScrollView {
            VStack(spacing: 0) { content() }.motion(.move, value: opening)
        }
        .background(Ink.page)
        .scrollBounceBehavior(.basedOnSize)
        .scrollDismissesKeyboard(.interactively)
        .safeAreaBar(edge: .bottom, spacing: 0) { foot().padding(.horizontal, Card.margin).padding(.vertical, 10) }
        .modifier(BehindKeyboard())
        // The page says it larger.
        .toolbar(removing: .title)
        .navigationBarTitleDisplayMode(.inline)
    }

    // ---------- What it asks ----------

    private var isEspn: Bool { provider == .espn }

    private var head: some View { words(.league, "Find Your League", isEspn ? "Paste your ESPN league’s address or ID." : "Enter your Sleeper username.") }

    /// What a page asks. Once it has been answered its icon goes to the middle of the page and stands for what is being read, with
    /// nothing else to see.
    private func words(_ icon: Icon, _ title: String, _ line: String) -> some View {
        let stage = app.league?.stage ?? .closed
        return VStack(alignment: opening == nil ? .leading : .center, spacing: 4) {
            LoadingTile(opening == nil ? icon : stage.icon, said: opening.map { Spoken.sentence(["Opening \($0)", stage.words]) }).padding(.bottom, opening == nil ? 12 : 0)
            if opening == nil {
                Text(title).textRole(.hero).foregroundStyle(Ink.words).accessibilityAddTraits(.isHeader)
                Text(line).textRole(.body).foregroundStyle(Ink.detail).morphs(line)
            }
        }
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, minHeight: opening == nil ? nil : app.height * 0.6, alignment: opening == nil ? .leading : .center)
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
            HStack(spacing: 10) {
                if looking != nil { ProgressView().tint(Ink.onHero.color(in: app.theme)) }
                let words = looking != nil ? "Looking…" : isEspn ? "Find League" : "Find Leagues"
                Text(words).morphs(words)
            }
        }
        .contentAction(main: true, wide: true)
        .accessibilityIdentifier("find")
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
                isTyping = false
                self.found = found
            } catch {
                // Cancelled, it was for something typed before.
                if Task.isCancelled { return }
                let said = error.said(or: isEspn ? "Couldn’t reach ESPN. Check your connection and try again." : "Couldn’t reach Sleeper. Check your connection and try again.")
                trouble = said
                Feel.error.play()
                AccessibilityNotification.Announcement(said).post()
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
            open([SavedLeague(LoadArg(username: name, leagueId: LeagueID(leagues[0].id)), name: leagues[0].name)])
            return nil
        }
        checked = Set(leagues.map(\.id))
        return .leagues(leagues, of: name)
    }

    private func open(_ leagues: [SavedLeague]) {
        // From Settings, Week is there to open it on.
        if let close { close() } else { opening = leagues.first?.title }
        app.add(leagues, arriving: close == nil)
    }

    // ---------- What it found ----------

    @ViewBuilder private var picking: some View {
        switch found {
        case .leagues(let leagues, let username): pick(leagues, of: username)
        case .teams(let league): pick(in: league)
        case nil: EmptyView()
        }
    }

    private func pick(_ leagues: [Finder.Found], of username: String) -> some View {
        let args = leagues.map { SavedLeague(LoadArg(username: username, leagueId: LeagueID($0.id)), name: $0.name) }
        let new = zip(leagues, args).filter { checked.contains($0.id) && !app.leagues.has($1.arg) }.map(\.1)
        return page {
            words(.league, "Your Leagues", "Pick the ones you want in the app.")
            if opening == nil {
                Panel {
                    Lines(Array(zip(leagues, args)).map { Row(league: $0, saved: $1) }, divided: true) { row in
                        let isIn = app.leagues.has(row.saved.arg)
                        Choice(id: row.id, name: row.league.name, detail: isIn ? "Already in the app" : "\(row.league.teams) teams", isOn: isIn || checked.contains(row.id)) {
                            checked.formSymmetricDifference([row.id])
                        }
                        .disabled(isIn)
                    }
                }
                .feels(.tick, checked)
            }
        } foot: {
            if opening == nil {
                Button(new.count > 1 ? "Add \(new.count) Leagues" : "Add League") { open(new) }
                    .contentAction(main: true, wide: true)
                    .disabled(new.isEmpty)
                    .accessibilityIdentifier("add leagues")
            }
        }
        // The one that will open, being read while the others are looked at.
        .task(id: new.first?.id) { if let first = new.first { await app.readAhead(first.arg) } }
        .navigationTitle("Your Leagues")
        .navigationBarBackButtonHidden(opening != nil)
    }
    private struct Row: Identifiable {
        let league: Finder.Found
        let saved: SavedLeague
        var id: String { league.id }
    }

    private func pick(in league: EspnFound) -> some View {
        page {
            words(.team, "Pick Your Team", league.league)
            if opening == nil {
                if let next = league.renews {
                    Banner("These are \(league.season)’s teams. The league moves to \(next) once it renews on ESPN.", icon: .info).onPage()
                }
                Panel {
                    Lines(league.teams, divided: true) { team in
                        Choice(id: team.id.rawValue, name: team.name, detail: team.owner, logo: team.logo) {
                            open([SavedLeague(LoadArg(provider: .espn, leagueId: league.id, teamId: team.id), name: league.league)])
                        }
                    }
                }
            }
        } foot: {
            EmptyView()
        }
        // Whoever you are in it, the league is the same.
        .task { if let first = league.teams.first { await app.readAhead(LoadArg(provider: .espn, leagueId: league.id, teamId: first.id)) } }
        .navigationTitle("Pick Your Team")
        .navigationBarBackButtonHidden(opening != nil)
    }
}

/// A league to have or not, with a check; or, without `isOn`, a team to go on with.
private struct Choice: View {
    let id: String
    let name: String
    let detail: String
    var logo: String?
    var isOn: Bool?
    let pick: () -> Void

    var body: some View {
        Button(action: pick) {
            ListRow(name, detail: detail) {
                CrestPicture(logo.flatMap { URL(string: $0) }, name: name, id: id)
            } figures: {
                if let isOn { CheckMark(isOn: isOn) } else { IconImage(.forward, size: 18).foregroundStyle(Ink.detail) }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.row)
        .accessibilityLabel(Spoken.sentence([name, detail]))
        .accessibilityAddTraits(isOn == true ? .isSelected : [])
        .accessibilityIdentifier("pick \(name)")
    }
}

/// The page's colour to the screen's edges, under the keyboard too, whose corners are round.
private struct BehindKeyboard: ViewModifier {
    func body(content: Content) -> some View { content.background { Rectangle().fill(Ink.page).ignoresSafeArea() } }
}
