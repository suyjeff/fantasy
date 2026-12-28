import SwiftUI

/// A fantasy team's picture, in a square with round corners where a player's is a circle, or its initials on a colour of its
/// own, which on a side's colour is a shade of that: a third colour would be on neither side. Its name is always beside it, so VoiceOver skips it.
public struct CrestPicture: View {
  private let url: URL?
  private let name: String
  private let id: String
  private let size: CGFloat
  @Environment(\.colorScheme) private var scheme
  @Environment(\.theme) private var theme
  @Environment(\.ground) private var ground

  /// `id` picks the colour, so that a team has the same one everywhere.
  public init(_ url: URL?, name: String, id: String, size: CGFloat = 36) {
    self.url = url
    self.name = name
    self.id = id
    self.size = size
  }

  public var body: some View {
    let color = CrestColor.of(id, dark: scheme == .dark)
    Picture(
      url: url, initials: Initials.of(name), size: size, radius: size * 0.28, fill: ground.isFilled ? on(.heroBox) : color.fill.color, words: ground.isFilled ? on(.words) : color.words.color
    )
    .grows()
  }
}

extension CrestPicture {
  private func on(_ ink: Ink) -> Color { ink.color(in: theme, Look(dark: scheme == .dark, high: false), on: ground) }
}

/// A player on his NFL team's colour, or a team's defense by its logo.
public struct FacePicture: View {
  private let url: URL?
  private let name: String
  private let team: String?
  private let isDefense: Bool
  private let size: CGFloat
  private let status: Status?
  private let isPlain: Bool
  @ScaledMetric(relativeTo: .body) private var scale = 1.0
  @Environment(\.colorScheme) private var scheme
  @Environment(\.theme) private var theme

  /// Why he may not play, on his picture's corner: "Q", or "O" once it is settled.
  public struct Status: Sendable {
    let text: String
    let out: Bool

    public init(_ text: String, out: Bool) { (self.text, self.out) = (text, out) }
  }

  /// `plain` is for a head in his team's colour, where he stands on a lighter shade of it.
  public init(_ url: URL?, name: String, team: String?, isDefense: Bool = false, size: CGFloat = 40, status: Status? = nil, plain: Bool = false) {
    self.url = url
    self.name = name
    self.team = team
    self.isDefense = isDefense
    self.size = size
    self.status = status
    isPlain = plain
  }

  public var body: some View {
    Group {
      if isDefense, let team {
        TeamDisc(team, size: size)
      } else {
        let fill = TeamColor.of(team, dark: scheme == .dark)
        Picture(
          url: url, initials: Initials.of(name), size: size, radius: size / 2,
          fill: isPlain ? Ink.onHero.color(in: theme).opacity(Wash.onHero) : fill.color, words: isPlain ? Ink.onHero.color(in: theme) : TeamColor.words(on: fill).color)
      }
    }
    .grows()
    .overlay(alignment: .bottomTrailing) { if let status { mark(status).offset(x: 4, y: 3) } }
  }

  private func mark(_ status: Status) -> some View {
    Text(status.text)
      .lettering(12 * scale)
      .foregroundStyle(status.out ? AnyShapeStyle(Behind()) : AnyShapeStyle(Ink.caution))
      .padding(.horizontal, 4)
      .frame(minWidth: 16 * scale, minHeight: 16 * scale)
      .background(status.out ? Ink.down : Ink.cautionFill, in: Capsule())
      .background { Capsule().fill(Behind()).padding(-2) }
      .fixedSize()
      .accessibilityHidden(true)
  }
}

/// An NFL team's logo, on a little of its colour, or on white where what is behind has a team's colour already. Its letters
/// until the logo is in, and when it never comes.
public struct TeamDisc: View {
  private let team: String
  private let size: CGFloat
  @Environment(\.colorScheme) private var scheme
  @Environment(\.ground) private var ground

  public init(_ team: String, size: CGFloat = 34) {
    self.team = team
    self.size = size
  }

  public var body: some View {
    let dark = scheme == .dark && !ground.isFilled
    Picture(
      url: TeamColor.logo(team, dark: dark), initials: team, size: size, radius: size / 2,
      fill: ground.isFilled ? .white : TeamColor.disc(team, dark: dark).color, words: dark ? .white : .black, isLogo: true
    )
    .grows()
  }
}

/// Several pictures as one, each over the last with a ring of what is behind them.
public struct Overlapped<Item: Identifiable, Art: View>: View {
  private let items: [Item]
  private let art: (Item) -> Art

  public init(_ items: [Item], @ViewBuilder art: @escaping (Item) -> Art) {
    self.items = items
    self.art = art
  }

  public var body: some View {
    HStack(spacing: -9) {
      ForEach(items) { item in
        art(item).background { Circle().fill(Behind()).padding(-2) }
      }
    }
    .accessibilityHidden(true)
  }
}

extension View {
  /// Up to the first accessibility size, so the names beside pictures keep their room.
  public func grows() -> some View { dynamicTypeSize(...DynamicTypeSize.accessibility1) }
}

/// A picture that never shows a broken one: initials until it arrives, and when it doesn't. It grows with the type beside
/// it, as far as `grows` lets it, which has to be outside it: that is where it reads the size.
private struct Picture: View {
  let url: URL?
  let initials: String
  let size: CGFloat
  let radius: CGFloat
  let fill: Color
  let words: Color
  /// Drawn whole, clear of the shape's edge.
  let isLogo: Bool
  @ScaledMetric(relativeTo: .body) private var scale = 1.0
  @State private var image: UIImage?

  init(url: URL?, initials: String, size: CGFloat, radius: CGFloat, fill: Color, words: Color, isLogo: Bool = false) {
    (self.url, self.initials, self.size, self.radius, self.fill, self.words, self.isLogo) = (url, initials, size, radius, fill, words, isLogo)
    // One seen before is there from the first frame.
    _image = State(initialValue: url.flatMap(Pictures.kept))
  }

  var body: some View {
    let side = size * scale
    ZStack {
      if let image, isLogo {
        Image(uiImage: image).resizable().aspectRatio(contentMode: .fit).padding(side * 0.12).transition(.opacity)
      } else if let image {
        // One with nothing behind him stands in the shape, his head clear of its edge. Any other fills it.
        let tall = url?.pathExtension == "png" && radius * 2 >= size ? side * 0.86 : side
        Image(uiImage: image).resizable().aspectRatio(contentMode: .fill).frame(width: side, height: tall, alignment: .top)
          .frame(height: side, alignment: .bottom).transition(.opacity)
      } else {
        Text(initials)
          .lettering(side * (initials.count > 2 ? 0.3 : 0.38))
          .foregroundStyle(words)
          .lineLimit(1)
      }
    }
    .frame(width: side, height: side)
    .background(fill)
    .clipShape(.rect(cornerRadius: radius * scale, style: .continuous))
    .accessibilityHidden(true)
    .task(id: url) {
      guard let url else { return image = nil }
      if let kept = Pictures.kept(url) { return image = kept }
      let read = await Pictures.read(url)
      if !Task.isCancelled { withAnimation(.fade) { image = read } }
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
