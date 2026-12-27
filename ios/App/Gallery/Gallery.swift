import Design
import SwiftUI

/// Every primitive of the design system, a few to a page: `-gallery` opens the first page, `-gallery 4` the fourth.
/// The UI tests audit and picture each one. Every name and figure is made up.
struct Gallery: View {
    @State var page: Page

    enum Page: Int, CaseIterable {
        case type = 1, scores, figures, meters, charts, table, words, controls, taste, widgets

        var title: String {
            switch self {
            case .type: "Type and colour"
            case .scores: "Scores"
            case .figures: "Figures"
            case .meters: "Meters and tags"
            case .charts: "Charts"
            case .table: "Table"
            case .words: "Words and people"
            case .controls: "Controls"
            case .taste: "Yours to pick"
            case .widgets: "Widgets"
            }
        }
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
            .background(Color.page)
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
            .navigationDestination(for: String.self) { title in
                Text(title).textRole(.rowName).navigationTitle(title)
            }
        }
    }

    @ViewBuilder private var content: some View {
        switch page {
        case .type: TypePage()
        case .scores: ScoresPage()
        case .figures: FiguresPage()
        case .meters: MetersPage()
        case .charts: ChartsPage()
        case .table: TablePage()
        case .words: WordsPage()
        case .controls: ControlsPage()
        case .taste: TastePage()
        case .widgets: WidgetsPage()
        }
    }
}
