import SwiftUI

/// A manager's picture, in a circle, or their initial. Their name is always beside it, so VoiceOver skips it.
public struct Avatar: View {
  private let url: URL?
  private let name: String
  private let size: CGFloat

  public init(_ url: URL?, name: String, size: CGFloat = 32) {
    self.url = url
    self.name = name
    self.size = size
  }

  public var body: some View {
    Picture(url: url, initials: Initials.of(name, count: 1), size: size, radius: size / 2, fit: .fill)
      .dynamicTypeSize(...DynamicTypeSize.accessibility1)
  }
}

/// A player's headshot, or his team's logo for a defense, or initials.
public struct PlayerAvatar: View {
  private let url: URL?
  private let name: String
  private let isDefense: Bool
  private let size: CGFloat

  public init(_ url: URL?, name: String, isDefense: Bool = false, size: CGFloat = 36) {
    self.url = url
    self.name = name
    self.isDefense = isDefense
    self.size = size
  }

  public var body: some View {
    Picture(url: url, initials: Initials.of(name), size: size, radius: size / 4, fit: isDefense ? .fit : .fill)
      .dynamicTypeSize(...DynamicTypeSize.accessibility1)
  }
}

/// A picture that never shows a broken one: initials until it arrives, and when it doesn't. It grows with the type beside
/// it, up to the first accessibility size, so names keep their room.
private struct Picture: View {
  let url: URL?
  let initials: String
  let size: CGFloat
  let radius: CGFloat
  let fit: ContentMode
  @ScaledMetric(relativeTo: .body) private var scale = 1.0

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: radius * scale, style: .continuous)
    AsyncImage(url: url) { phase in
      if let image = phase.image {
        image.resizable().aspectRatio(contentMode: fit)
      } else {
        Text(initials)
          .font(.custom(FontFace.text.postScriptName(.semibold), size: max(11, size * 0.36), relativeTo: .body))
          .foregroundStyle(Color.ink(.detail))
      }
    }
    .frame(width: size * scale, height: size * scale)
    .background(Color(uiColor: .tertiarySystemFill))
    .clipShape(shape)
    .overlay(shape.strokeBorder(Color.primary.opacity(0.1), lineWidth: 1))
    .accessibilityHidden(true)
  }
}
