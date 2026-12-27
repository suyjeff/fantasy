import SwiftUI

extension View {
  /// Sets text in one of the type table's roles. It grows with Dynamic Type and steps up a weight for Bold Text.
  public func textRole(_ role: TypeRole) -> some View { modifier(RoleFont(role: role)) }
}

extension Font {
  /// For the few places that take a font and not a view. They read `legibilityWeight` themselves.
  public static func role(_ role: TypeRole, bold: Bool) -> Font {
    let name = role.face.postScriptName(bold ? role.weight.heavier : role.weight)
    let font = Font.custom(name, size: role.size, relativeTo: role.style.system)
    return role.tabular ? font.monospacedDigit() : font
  }
}

private struct RoleFont: ViewModifier {
  let role: TypeRole
  @Environment(\.legibilityWeight) private var legibility

  func body(content: Content) -> some View {
    content.font(.role(role, bold: legibility == .bold))
  }
}

extension TypeRole.Style {
  var system: Font.TextStyle {
    switch self {
    case .largeTitle: .largeTitle
    case .title2: .title2
    case .title3: .title3
    case .headline: .headline
    case .body: .body
    case .subheadline: .subheadline
    case .footnote: .footnote
    case .caption2: .caption2
    }
  }
}
