import SwiftUI

/// Nothing to show yet: the system's own view over the dot grid.
public struct EmptyState: View {
  private let title: String
  private let icon: Icon
  private let detail: String?
  private let actionTitle: String?
  private let action: @MainActor () -> Void

  public init(_ title: String, icon: Icon, detail: String? = nil) {
    self.init(title, icon: icon, detail: detail, actionTitle: nil) {}
  }

  public init(_ title: String, icon: Icon, detail: String? = nil, actionTitle: String?, action: @escaping @MainActor () -> Void) {
    self.title = title
    self.icon = icon
    self.detail = detail
    self.actionTitle = actionTitle
    self.action = action
  }

  public var body: some View {
    ContentUnavailableView {
      Label { Text(title).textRole(.trayTitle) } icon: { IconImage(icon, size: 48) }
    } description: {
      if let detail { Text(detail).textRole(.rowDetail).foregroundStyle(Color.ink(.detail)) }
    } actions: {
      if let actionTitle { Button(actionTitle, action: action).contentAction() }
    }
    .background(DotGrid())
  }
}

/// The dot grid from the web app and the icon: behind an empty state or the reveal, never behind content that scrolls.
public struct DotGrid: View {
  public init() {}

  public var body: some View {
    Canvas { context, size in
      var dots = Path()
      for x in stride(from: 8.0, to: size.width, by: 16) {
        for y in stride(from: 8.0, to: size.height, by: 16) {
          dots.addEllipse(in: CGRect(x: x - 0.75, y: y - 0.75, width: 1.5, height: 1.5))
        }
      }
      context.fill(dots, with: .color(.primary.opacity(0.18)))
    }
    .accessibilityHidden(true)
  }
}

extension View {
  /// The one filled button a screen may have, floating above its content.
  public func prominentAction() -> some View { modifier(Prominent()) }

  /// Every other button in the content: plain words on a soft fill, as wide as the section when `wide`.
  public func contentAction(wide: Bool = false) -> some View { buttonStyle(Soft(wide: wide)) }
}

/// Round ends, where a filter has corners and an arrow.
private struct Soft: ButtonStyle {
  let wide: Bool

  func makeBody(configuration: Configuration) -> some View { Face(configuration: configuration, wide: wide) }

  private struct Face: View {
    let configuration: ButtonStyleConfiguration
    let wide: Bool
    @Environment(\.isEnabled) private var isEnabled
    @Environment(\.colorSchemeContrast) private var contrast

    var body: some View {
      let shape = RoundedRectangle(cornerRadius: 20, style: .continuous)
      configuration.label
        .textRole(.chip)
        .multilineTextAlignment(.center)
        .foregroundStyle(configuration.role == .destructive ? Color.ink(.down) : isEnabled ? Color.primary : Color.ink(.detail))
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        .frame(maxWidth: wide ? .infinity : nil, minHeight: 40)
        .background(shape.fill(Color.fill))
        .overlay(shape.strokeBorder(Color.primary.opacity(0.5), lineWidth: contrast == .increased ? 1 : 0))
        .frame(minHeight: 44)
        .contentShape(Rectangle())
        .pressed(configuration.isPressed)
    }
  }
}

private struct Prominent: ViewModifier {
  @Environment(\.designAccent) private var accent

  func body(content: Content) -> some View {
    content
      .buttonStyle(.glassProminent)
      .tint(Color.ink(accent.ink))
      .foregroundStyle(Color.ink(.onAccent))
  }
}
