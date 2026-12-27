import SwiftUI

extension View {
  /// Sets text in one of the type table's roles. It grows with Dynamic Type and steps up a weight for Bold Text.
  /// `weight` is for a score, whose weight says whether it is in.
  public func textRole(_ role: TypeRole, weight: FontWeight? = nil) -> some View { modifier(RoleFont(role: role, weight: weight)) }
}

extension Font {
  /// For the few places that take a font and not a view. They read `legibilityWeight` themselves.
  public static func role(_ role: TypeRole, weight: FontWeight? = nil, bold: Bool) -> Font {
    let weight = weight ?? role.weight
    let bought = role.face == .mono && DesignFonts.hasFigures
    let name = (role.face == .mono && !bought ? .text : role.face).postScriptName(bold ? weight.heavier : weight)
    // MonoLisa's digits are a little smaller than Allo's at one size, and much wider.
    let font = Font.custom(name, size: bought ? role.size * 0.97 : role.size, relativeTo: role.style.system)
    return role.isFigure && !bought ? font.monospacedDigit() : font
  }
}

private struct RoleFont: ViewModifier {
  let role: TypeRole
  let weight: FontWeight?
  @Environment(\.legibilityWeight) private var legibility

  func body(content: Content) -> some View {
    content.font(.role(role, weight: weight, bold: legibility == .bold))
  }
}

extension TypeRole.Style {
  var system: Font.TextStyle {
    switch self {
    case .largeTitle: .largeTitle
    case .title: .title
    case .title2: .title2
    case .title3: .title3
    case .headline: .headline
    case .body: .body
    case .callout: .callout
    case .subheadline: .subheadline
    case .footnote: .footnote
    case .caption: .caption
    case .caption2: .caption2
    }
  }
}
