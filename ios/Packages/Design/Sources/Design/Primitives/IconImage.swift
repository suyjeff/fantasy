import SwiftUI

extension Image {
  /// As drawn, for where the system sets the size: a menu, a toolbar, the tab bar. A label says what it is.
  public init(_ icon: Icon, filled: Bool = false) { self.init(decorative: filled ? icon.filled : icon.name, bundle: .module) }
  /// One that stands without words.
  public init(_ icon: Icon, filled: Bool = false, said: String) { self.init(filled ? icon.filled : icon.name, bundle: .module, label: Text(said)) }
}

extension Label where Title == Text, Icon == Image {
  public init(_ title: String, icon: DesignCore.Icon) {
    self.init { Text(title) } icon: { Image(icon) }
  }
}

/// An icon among words: it grows with them, and takes their colour. VoiceOver skips it.
public struct IconImage: View {
  private let icon: DesignCore.Icon
  @ScaledMetric private var size: CGFloat

  public init(_ icon: DesignCore.Icon, size: CGFloat = 20, relativeTo style: Font.TextStyle = .body) {
    self.icon = icon
    _size = ScaledMetric(wrappedValue: size, relativeTo: style)
  }

  public var body: some View {
    Image(icon).resizable().scaledToFit().frame(width: size, height: size).accessibilityHidden(true)
  }

  /// For an icon alone in the middle of a shape: one that is heavier at one side is moved until it looks centered.
  public func centered() -> some View {
    let (x, y) = icon.lean
    return offset(x: size * x, y: size * y)
  }
}
