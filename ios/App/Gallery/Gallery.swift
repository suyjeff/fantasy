#if TEST_LEAGUES
import Design
import SwiftUI

/// Every primitive of the design system, a family to a page, in each state it can be in: `-gallery` opens the first page, `-gallery 4` the fourth.
/// The UI tests audit and picture each one. Every name and figure is made up.
struct Gallery: View {
    @State var page: Page

    enum Page: Int, CaseIterable {
        case type = 1, themes, cards, rows, pairs, figures, charts, words, pictures, controls, widgets, loading

        var title: String { rawValue == 1 ? "Type and Color" : "\(self)".capitalized }
    }

    /// The page the app was asked to open, or nil for the app itself.
    static var launchPage: Page? {
        guard ProcessInfo.processInfo.arguments.contains("-gallery") else { return nil }
        return Page(rawValue: UserDefaults.standard.integer(forKey: "gallery")) ?? .type
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 0) { content }
            }
            .id(page)
            .background(Ink.page)
            .navigationTitle(page.title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        page = Page(rawValue: page.rawValue + 1) ?? .type
                    } label: {
                        Label("Next page", icon: .forward)
                    }
                }
            }
        }
    }

    @ViewBuilder private var content: some View {
        switch page {
        case .type: TypePage()
        case .themes: ThemesPage()
        case .cards: CardsPage()
        case .rows: RowsPage()
        case .pairs: PairsPage()
        case .figures: FiguresPage()
        case .charts: ChartsPage()
        case .words: WordsPage()
        case .pictures: PicturesPage()
        case .controls: ControlsPage()
        case .widgets: WidgetsPage()
        case .loading: LoadingPage()
        }
    }
}

/// The longest names a row has to hold: as long as Sleeper lets a team's be, and a real player's.
enum Longest {
    static let team = "The Unbearable Lightness of Be"
    static let player = "Marquez Valdes-Scantling III"
}
#endif
