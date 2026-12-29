import SwiftUI

/// Nothing to show yet, and what to do about it.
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
      Label {
        Text(title).textRole(.title)
      } icon: {
        IconImage(icon, size: 32).foregroundStyle(Ink.words).frame(width: 72, height: 72).background(Ink.words.opacity(0.08), in: .rect(cornerRadius: 24, style: .continuous))
      }
    } description: {
      if let detail { Text(detail).textRole(.body).foregroundStyle(Ink.detail) }
    } actions: {
      if let actionTitle { Button(actionTitle, action: action).contentAction(main: true) }
    }
    .foregroundStyle(Ink.words)
  }
}

/// The dot grid from the web app and the icon, behind the reveal.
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
