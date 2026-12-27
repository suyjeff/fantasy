import UIKit

/// Sets navigation titles in Allo through the bar's title attributes and nothing else: giving a bar an appearance with a
/// background would take its glass away. Bars drawn after this use it, so call it before the first one.
@MainActor
public enum NavigationTitles {
  public static func apply() {
    let bold = UIAccessibility.isBoldTextEnabled
    let bar = UINavigationBar.appearance()
    // A long title at the largest sizes has to share the bar's width, so it stops growing at 50.
    if let large = font(.text, TypeRole.hero.weight, TypeRole.hero.size, .largeTitle, max: 50, bold: bold) { bar.largeTitleTextAttributes = [.font: large] }
    // The collapsed title doesn't grow, as the system's own doesn't: holding it shows it large.
    if let small = UIFont(name: FontFace.text.postScriptName(bold ? .bold : TypeRole.title.weight), size: TypeRole.title.size) { bar.titleTextAttributes = [.font: small] }
  }

  private static func font(
    _ face: FontFace, _ weight: FontWeight, _ size: CGFloat, _ style: UIFont.TextStyle, max: CGFloat, bold: Bool
  ) -> UIFont? {
    UIFont(name: face.postScriptName(bold ? weight.heavier : weight), size: size)
      .map { UIFontMetrics(forTextStyle: style).scaledFont(for: $0, maximumPointSize: max) }
  }
}
