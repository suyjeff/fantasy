import UIKit

/// Sets navigation titles in Allo through the bar's title attributes and nothing else: giving a bar an appearance with a
/// background would take its glass away. Bars drawn after this use it, so call it before the first one.
@MainActor
public enum NavigationTitles {
  public static func apply() {
    func font(_ role: TypeRole) -> UIFont? { UIFont(name: FontFace.text.postScriptName(UIAccessibility.isBoldTextEnabled ? .bold : role.weight), size: role.size) }
    let bar = UINavigationBar.appearance()
    // A long title at the largest sizes has to share the bar's width, so it stops growing at 50.
    if let large = font(.hero) { bar.largeTitleTextAttributes = [.font: UIFontMetrics(forTextStyle: .largeTitle).scaledFont(for: large, maximumPointSize: 50)] }
    // The collapsed title doesn't grow, as the system's own doesn't: holding it shows it large.
    if let small = font(.title) { bar.titleTextAttributes = [.font: small] }
  }
}
