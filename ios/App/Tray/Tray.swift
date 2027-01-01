import Design
import LeagueModel
import Observation
import Screens
import Slices
import SwiftUI

/// The one tray: a system sheet over the tabs that holds one subject at a time and changes height to fit it. What it shows
/// is always the trail's last route; its leading control closes the first and goes back from the rest.
struct Tray: View {
    let app: AppModel
    let league: League
    @State private var size = TraySize()
    /// The last it showed, for as long as the sheet takes to leave.
    @State private var held: Route?
    @State private var detents: Set<PresentationDetent> = [.medium]
    @State private var detent = PresentationDetent.medium
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        NavigationStack {
            Group {
                if let route = app.trail.tray ?? held { TrayContent(route: route, league: league).id(route).transition(.opacity) }
            }
            .motion(.fade, value: app.trail.tray)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button {
                        app.trail.back()
                    } label: {
                        Label(app.trail.goesBack ? "Back" : "Close", icon: app.trail.goesBack ? .back : .close)
                            .contentTransition(reduceMotion ? .identity : .opacity)
                    }
                    // Over a player's colours as well as the page's, so the glass picks what reads on it.
                    .tint(.primary)
                    .accessibilityIdentifier("route \((app.trail.tray ?? app.trail.shown).path)")
                }
            }
        }
        .environment(app)
        .environment(size)
        .presentationDetents(detents, selection: $detent)
        .onChange(of: app.trail.tray, initial: true) { _, route in
            guard let route else { return }
            // VoiceOver starts again at the top of what replaced it.
            if held != nil { UIAccessibility.post(notification: .screenChanged, argument: nil) }
            held = route
        }
        .onChange(of: size.shown.map { Fit(height: TrayHeight($0.kind, content: $0.height, screen: app.height), isFull: $0.opensFull) }) { _, fit in
            switch fit?.height {
            case .fits(let height):
                (detents, detent) = ([.height(height)], .height(height))
            case .scrolls:
                // One pulled all the way up stays there. A matchup starts there: the page behind it opens with the same score.
                (detents, detent) = ([.medium, .large], detent == .large || fit?.isFull == true ? .large : .medium)
            case nil: break
            }
        }
    }
}

/// What a tray's height turns on: one page that scrolls can open half way up and the next at the top.
private struct Fit: Equatable {
    let height: TrayHeight
    let isFull: Bool
}

/// How tall what a tray holds is, once it has been laid out.
@MainActor @Observable
final class TraySize {
    struct Shown: Equatable {
        var kind: Route.Kind
        /// Opens at the top of the screen.
        var opensFull = false
        var height: Double
    }
    var shown: Shown?
}

private struct TrayContent: View {
    let route: Route
    let league: League

    var body: some View {
        switch route {
        case .player(let id): PlayerTray(id: id, league: league)
        case .team(let id): TeamTray(id: id, league: league)
        case .matchup(let a, let b, let week): MatchupTray(a: a, b: b, week: week, league: league)
        case .game(let key): GameTray(key: key, league: league)
        case .startSit(let ids): StartSitTray(ids: ids, league: league)
        case .waiver(let id): WaiverTray(id: id, league: league)
        case .trade(let key): TradeTray(key: key, league: league)
        case .share(let key): ShareTray(key: key, league: league)
        case .plays: PlaysTray(league: league)
        case .games: GamesTray(league: league)
        case .compare: CompareTray(league: league)
        case .season: SeasonTray(league: league)
        case .method: MethodTray(league: league)
        case .champions: ChampionsTray(league: league)
        case .recap(let round): RecapTray(round: round, league: league)
        case .paths(let id): PathsTray(id: id, league: league)
        case .settings: SettingsTray(league: league)
        case .tab, .part: EmptyView()
        }
    }
}

/// One tray's page: its title in the bar, and its sections.
struct TrayPage<Content: View>: View {
    private let title: String
    private let shows: Route
    private let named: Bool
    private let content: Content
    @Environment(TraySize.self) private var size
    @Environment(\.theme) private var theme
    @State private var height: CGFloat = 0
    /// The bar's, until the scroll view says.
    @State private var top: CGFloat = 60

    /// `shows` is what the engine answered about, which the UI tests hold against the trail. `named` pages open with a
    /// `HeroBlock` that says the title, so only VoiceOver reads it in the bar.
    init(_ title: String, shows: Route, named: Bool = false, @ViewBuilder content: () -> Content) {
        self.title = title
        self.shows = shows
        self.named = named
        self.content = content()
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 0) { content }
                .padding(.top, named ? 0 : 4)
                .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { new in
                    height = new
                    measure()
                }
        }
        .onScrollGeometryChange(for: CGFloat.self) { $0.contentInsets.top } action: { _, new in
            top = new
            measure()
        }
        .scrollBounceBehavior(.basedOnSize)
        .background(Ink.page)
        .navigationTitle(title)
        .toolbar {
            ToolbarItem(placement: .principal) {
                Text(title).textRole(.title).lineLimit(2).minimumScaleFactor(0.7).multilineTextAlignment(.center)
                    .foregroundStyle(named ? Color.clear : Ink.words.color(in: theme))
                    .dynamicTypeSize(...DynamicTypeSize.xLarge)
                    .accessibilityAddTraits(.isHeader)
                    .accessibilityIdentifier("shows \(shows.path)")
            }
        }
    }

    private func measure() {
        if height > 0 { size.shown = .init(kind: shows.kind, opensFull: shows.opensFull, height: height + top) }
    }
}

/// A tray's slice, or a tab's: asked for as it opens and whenever the league has something new, with the old one up meanwhile.
/// What the same place said before (`League.answers`) is there in the first frame.
///
/// `content` runs in here, so a state that only `content` reads doesn't draw its owner again when it moves before the first
/// answer. Read such a state in the owner's body too.
struct Asked<Slice: Equatable & Sendable, Content: View>: View {
    private let league: League
    private let about: Route
    private let again: AnyHashable
    private let after: Int
    private let betters: Job?
    private let ask: @MainActor () async throws -> Slice?
    private let content: (Slice) -> Content
    @State private var slice: Slice?
    /// Whether `slice` is from before it opened, and nothing has been answered since.
    @State private var isOld = true
    @State private var trouble: String?
    /// Whether asking again could go better: it failed, and wasn't answered with nothing.
    @State private var failed = false
    @State private var tries = 0
    /// How many steps of `betters` are in.
    @State private var steps = 0

    /// `betters` is a job whose every step makes the answer better, and asks again. The page stands without it.
    ///
    /// Moving `again` or `after` asks again, as `round` does. `about` and `again` are where the answer is kept, so together they
    /// hold all that the question turns on. `after` counts what has come in meanwhile that makes the same question's answer better.
    init(_ league: League, about: Route, again: AnyHashable = 0, after: Int = 0, betters: Job? = nil, _ ask: @escaping @MainActor () async throws -> Slice?, @ViewBuilder content: @escaping (Slice) -> Content) {
        self.league = league
        self.about = about
        self.again = again
        self.after = after
        self.betters = betters
        self.ask = ask
        self.content = content
        _slice = State(initialValue: league.answers.last(at: [about, again]))
    }

    var body: some View {
        Group {
            if let slice {
                content(slice)
            } else if let trouble {
                EmptyState(trouble, icon: failed ? .warning : .nobody, detail: failed ? nil : about.help, actionTitle: failed ? "Try Again" : nil) {
                    self.trouble = nil
                    tries += 1
                }
            } else {
                Waiting()
            }
        }
        .task(id: [AnyHashable(league.round), again, AnyHashable(after + steps), AnyHashable(tries)]) {
            let place = [AnyHashable(about), again]
            // A filter that is back where it was.
            if let last: Slice = league.answers.last(at: place), last != slice { slice = last }
            do {
                let new = try await ask()
                try Task.checkCancellation()
                league.answers.keep(new, at: place)
                // Most rounds change nothing here, and then nothing is drawn again.
                if new != slice { slice = new }
                (isOld, trouble, failed) = (false, new == nil ? about.gone : nil, false)
            } catch is CancellationError {
                // The tray closed, or the league is asked again.
            } catch {
                if isOld { slice = nil }
                (trouble, failed) = (error.said(or: "Check your connection and try again."), true)
            }
        }
        .task(id: [AnyHashable(league.round), AnyHashable(betters.map { "\($0)" })]) {
            guard let betters else { return }
            do { for try await _ in try await league.run(betters) { steps += 1 } } catch {}
        }
    }
}

/// A spinner, once there has been a wait: most answers are here before one would have turned.
private struct Waiting: View {
    @State private var isLong = false

    var body: some View {
        ProgressView()
            .opacity(isLong ? 1 : 0)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .task {
                if (try? await Task.sleep(for: .milliseconds(250))) != nil { isLong = true }
            }
    }
}

extension Route {
    /// A matchup and its plays start at the top of the screen: at half of it, they show only the score or the field that was there.
    fileprivate var opensFull: Bool {
        switch self {
        case .matchup, .plays: true
        default: false
        }
    }
}
