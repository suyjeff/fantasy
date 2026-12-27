import SwiftUI

/// A manager's picture, in a circle, or their initials. Their name is always beside it, so VoiceOver skips it.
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
    Picture(url: url, initials: Initials.of(name), size: size, radius: size / 2, fit: .fill)
      .dynamicTypeSize(...DynamicTypeSize.accessibility1)
  }
}

/// A player's headshot, or his team's logo for a defense, or initials.
public struct PlayerAvatar: View {
  private let url: URL?
  private let name: String
  private let isDefense: Bool
  private let size: CGFloat
  private let status: Status?
  @Environment(\.onHero) private var onHero

  /// Why he may not play, on his picture's corner: "Q", or "Out" once it is settled.
  public struct Status: Sendable {
    let text: String
    let out: Bool

    public init(_ text: String, out: Bool) { (self.text, self.out) = (text, out) }
  }

  public init(_ url: URL?, name: String, isDefense: Bool = false, size: CGFloat = 36, status: Status? = nil) {
    self.status = status
    self.url = url
    self.name = name
    self.isDefense = isDefense
    self.size = size
  }

  public var body: some View {
    Picture(url: url, initials: Initials.of(name), size: size, radius: size / 4, fit: isDefense ? .fit : .fill)
      .overlay(alignment: .bottomTrailing) { if let status { mark(status).offset(x: 6, y: 5) } }
      .dynamicTypeSize(...DynamicTypeSize.accessibility1)
  }

  private func mark(_ status: Status) -> some View {
    Text(status.text)
      .textRole(.tag)
      .foregroundStyle(Color.ink(status.out ? .onAccent : .caution))
      .padding(.horizontal, 4)
      .frame(minWidth: 17)
      .background(Color.ink(status.out ? .down : .cautionFill), in: .rect(cornerRadius: 6, style: .continuous))
      .overlay(RoundedRectangle(cornerRadius: 7, style: .continuous).inset(by: -1.5).strokeBorder(onHero ? Color.ink(.hero) : Color.panel, lineWidth: 1.5))
      .fixedSize()
      .accessibilityHidden(true)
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

  @State private var image: UIImage?

  init(url: URL?, initials: String, size: CGFloat, radius: CGFloat, fit: ContentMode) {
    (self.url, self.initials, self.size, self.radius, self.fit) = (url, initials, size, radius, fit)
    // One seen before is there from the first frame.
    _image = State(initialValue: url.flatMap(Pictures.kept))
  }

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: radius * scale, style: .continuous)
    ZStack {
      if let image {
        Image(uiImage: image).resizable().aspectRatio(contentMode: fit).transition(.opacity)
      } else {
        Text(initials)
          .font(.custom(FontFace.text.postScriptName(.semibold), size: max(11, size * 0.36), relativeTo: .body))
          .foregroundStyle(Color.ink(.detail))
      }
    }
    .frame(width: size * scale, height: size * scale)
    .background(Color.fill)
    .clipShape(shape)
    .overlay(shape.strokeBorder(Color.primary.opacity(0.1), lineWidth: 1))
    .accessibilityHidden(true)
    .task(id: url) {
      guard let url else { return image = nil }
      if let kept = Pictures.kept(url) { return image = kept }
      let read = await Pictures.read(url)
      if !Task.isCancelled { withAnimation(.easeOut(duration: 0.15)) { image = read } }
    }
  }
}

/// For a view drawn once, into a picture: its own pictures have to be there first.
@MainActor public enum PicturesAhead {
  /// Waits for each to land or fail.
  public static func read(_ urls: [URL]) async {
    await withTaskGroup { group in
      for url in Set(urls) where Pictures.kept(url) == nil { group.addTask { _ = await Pictures.read(url) } }
    }
  }
}

/// Pictures by address, for as long as the app runs. `AsyncImage` keeps none, and gives up on one whose row scrolls away
/// while it is on its way.
@MainActor private enum Pictures {
  private static let images: NSCache<NSURL, UIImage> = {
    let cache = NSCache<NSURL, UIImage>()
    cache.countLimit = 400
    return cache
  }()

  static func kept(_ url: URL) -> UIImage? { images.object(forKey: url as NSURL) }

  /// The bytes stay in `URLCache`, by what the server says of them.
  static func read(_ url: URL) async -> UIImage? {
    guard let (data, _) = try? await URLSession.shared.data(from: url), let image = await UIImage(data: data)?.byPreparingForDisplay() else { return nil }
    images.setObject(image, forKey: url as NSURL)
    return image
  }
}
