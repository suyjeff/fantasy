import Design
import Screens
import SwiftUI

@main
struct CeeEmCeeApp: App {
    private let launch = Launch()
    @State private var app: AppModel

    init() {
        DesignFonts.register()
        NavigationTitles.apply()
        // Here and not in a view, which can be made more than once: this opens the league.
        _app = State(wrappedValue: AppModel(Gallery.launchPage == nil && !launch.timings ? launch : nil))
    }

    var body: some Scene {
        WindowGroup {
            Group {
                if let page = Gallery.launchPage {
                    Gallery(page: page)
                } else {
                    league
                }
            }
            .themed(Theme(named: launch.theme) ?? app.theme)
            .launchContrast()
            .preferredColorScheme(launchAppearance)
        }
    }

    @ViewBuilder private var league: some View {
        #if TEST_LEAGUES
        if launch.timings { TimingsScreen() } else { root }
        #else
        root
        #endif
    }
    private var root: some View { RootView(app: app).task { Feel.prepare() } }

    /// `-appearance dark` or `-appearance light` opens the app that way. Without it, the phone decides.
    private var launchAppearance: ColorScheme? {
        switch UserDefaults.standard.string(forKey: "appearance") {
        case "dark": .dark
        case "light": .light
        default: nil
        }
    }
}
