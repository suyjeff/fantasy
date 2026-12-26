import Design
import Engine
import SwiftUI

@main
struct CeeEmCeeApp: App {
    init() {
        DesignFonts.register()
        NavigationTitles.apply()
    }

    var body: some Scene {
        WindowGroup {
            Group {
                if let page = Gallery.launchPage {
                    Gallery(page: page)
                } else {
                    Tabs()
                }
            }
            .accent(.blue)
            .launchContrast()
            .preferredColorScheme(launchAppearance)
        }
    }

    /// `-appearance dark` or `-appearance light` opens the app that way. Without it, the phone decides.
    private var launchAppearance: ColorScheme? {
        switch UserDefaults.standard.string(forKey: "appearance") {
        case "dark": .dark
        case "light": .light
        default: nil
        }
    }
}

/// The app's five places (plans/ios/PLAN.md, "Navigation"), empty until their tasks fill them.
private struct Tabs: View {
    var body: some View {
        TabView {
            Tab("Week", systemImage: "football") { Empty(title: "Week") }
            Tab("Team", systemImage: "person.3") { Empty(title: "Team") }
            Tab("Trades", systemImage: "arrow.left.arrow.right") { Empty(title: "Trades") }
            Tab("League", systemImage: "trophy") { Empty(title: "League") }
            Tab(role: .search) { Empty(title: "Search") }
        }
    }
}

private struct Empty: View {
    let title: String

    var body: some View {
        NavigationStack {
            ContentUnavailableView("Nothing here yet", systemImage: "square.dashed")
                .navigationTitle(title)
        }
    }
}
