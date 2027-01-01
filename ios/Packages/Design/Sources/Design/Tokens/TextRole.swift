import SwiftUI

extension View {
  /// Sets text in one of the type table's roles. It grows with Dynamic Type and steps up a weight for Bold Text.
  /// `quiet` is a figure that isn't in yet, or is only there to compare with: the lighter of the two weights.
  public func textRole(_ role: TypeRole, quiet: Bool = false) -> some View { modifier(RoleFont(role: role, quiet: quiet)) }

  /// Letters that are part of a shape, sized by it.
  public func lettering(_ size: CGFloat) -> some View { font(.custom(FontFace.text.postScriptName(.semibold), fixedSize: size)) }
}

extension Font {
  /// For the few places that take a font and not a view. They read `legibilityWeight` themselves.
  public static func role(_ role: TypeRole, quiet: Bool = false, bold: Bool) -> Font {
    let weight = quiet ? .regular : role.weight
    let face = role.face == .mono && !DesignFonts.hasFigures ? .text : role.face
    let name = face.postScriptName(bold ? weight.heavier : weight)
    // MonoLisa's digits are a little smaller than Allo's at one size, and much wider.
    let font = Font.custom(name, size: face == .mono ? role.size * 0.97 : role.size, relativeTo: role.style)
    // Allo's even digits, only where figures stand over one another: a foot on the 1 looks like another typeface in "Week 13".
    return role.face != face ? font.monospacedDigit() : font
  }
}

private struct RoleFont: ViewModifier {
  let role: TypeRole
  let quiet: Bool
  @Environment(\.legibilityWeight) private var legibility

  func body(content: Content) -> some View {
    content.font(.role(role, quiet: quiet, bold: legibility == .bold))
  }
}

extension TypeRole {
  /// The system text style it grows with.
  var style: Font.TextStyle {
    switch self {
    case .hero: .largeTitle
    case .large: .title2
    case .title, .body, .figure: .body
    case .detail, .label, .smallFigure: .footnote
    }
  }
}
