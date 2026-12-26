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

  /// Every other button in the content: the tint is behind plain words, since tinted words on it fall short of 4.5:1 in dark.
  public func contentAction() -> some View { buttonStyle(.bordered).foregroundStyle(Color.primary) }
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
