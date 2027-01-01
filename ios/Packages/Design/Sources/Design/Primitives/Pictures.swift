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

  static func radius(_ size: CGFloat) -> CGFloat { size * 0.28 }

  /// A team picture's outline, for what goes around one or stands among them.
  public static func shape(_ size: CGFloat) -> RoundedRectangle { RoundedRectangle(cornerRadius: radius(size), style: .continuous) }

  public var body: some View {
    let color = CrestColor.of(id, dark: scheme == .dark)
    Picture(
      url: url, initials: Initials.of(name), size: size, radius: Self.radius(size), fill: ground.isFilled ? Ink.heroBox.color(in: theme, on: ground) : color.fill.color, words: ground.isFilled ? Ink.words.color(in: theme, on: ground) : color.words.color
    )
    .grows()
  }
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
  @State private var drawn: Drawn?
  /// A row can be given another player's address before it has his picture.
  private struct Drawn {
    let url: URL
    let image: UIImage
  }

  init(url: URL?, initials: String, size: CGFloat, radius: CGFloat, fill: Color, words: Color, isLogo: Bool = false) {
    (self.url, self.initials, self.size, self.radius, self.fill, self.words, self.isLogo) = (url, initials, size, radius, fill, words, isLogo)
    // One seen before is there from the first frame.
    _drawn = State(initialValue: Self.kept(url, size))
  }
  private static func kept(_ url: URL?, _ size: CGFloat) -> Drawn? {
    url.flatMap { url in (Pictures.kept(url, .init(size)) ?? Pictures.kept(url, .row)).map { Drawn(url: url, image: $0) } }
  }

  var body: some View {
    let side = size * scale
    let image = (drawn?.url == url ? drawn : Self.kept(url, size))?.image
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
      guard let url else { return drawn = nil }
      let cut = Pictures.Cut(size)
      if let kept = Pictures.kept(url, cut) { return drawn = Drawn(url: url, image: kept) }
      // The row's, until the whole one is in.
      let had = Pictures.kept(url, .row).map { Drawn(url: url, image: $0) }
      drawn = had
      let start = ContinuousClock.now
      let read = await Pictures.read(url, cut)
      guard !Task.isCancelled, let new = read.map({ Drawn(url: url, image: $0) }) else { return }
      // It fades in where its initials were seen. One read from the phone is there before they are.
      if had != nil || ContinuousClock.now - start < .milliseconds(80) { drawn = new } else { withAnimation(.fade) { drawn = new } }
    }
  }
}

/// For a view drawn once, into a picture: its own pictures have to be there first.
@MainActor public enum PicturesAhead {
  /// Waits for each to land or fail.
  public static func read(_ urls: [URL]) async {
    await withTaskGroup { group in
      for url in Set(urls) where Pictures.kept(url, .whole) == nil { group.addTask { _ = await Pictures.read(url, .whole) } }
    }
  }
}

/// Pictures by address, for as long as the app runs. `AsyncImage` keeps none, and gives up on one whose row scrolls away
/// while it is on its way.
@MainActor private enum Pictures {
  /// As it came, or no larger than a row draws: a logo comes at sixteen times what a row has room for.
  enum Cut: String {
    case row, whole
    /// The longest side, in pixels.
    static let most: CGFloat = 240

    /// For a picture this many points across.
    init(_ size: CGFloat) { self = size > 66 ? .whole : .row }
  }

  private static let images: NSCache<NSString, UIImage> = {
    let cache = NSCache<NSString, UIImage>()
    cache.totalCostLimit = 80_000_000
    return cache
  }()
  /// On their way, for whoever asks for the same one meanwhile.
  private static var reading: [String: Task<UIImage?, Never>] = [:]

  /// The bytes stay in `URLCache`, which has room for a league's worth.
  private nonisolated static let session: URLSession = {
    URLCache.shared.diskCapacity = 150_000_000
    let setup = URLSessionConfiguration.default
    setup.urlCache = .shared
    setup.httpMaximumConnectionsPerHost = 16
    setup.httpShouldSetCookies = false
    return URLSession(configuration: setup)
  }()
  /// How long one stands before it is asked for again, behind the one that is up.
  private nonisolated static let stands: TimeInterval = 14 * 24 * 3600

  private static func name(_ url: URL, _ cut: Cut) -> String { "\(cut.rawValue) \(url.absoluteString)" }

  /// A whole one does for a row too.
  static func kept(_ url: URL, _ cut: Cut) -> UIImage? {
    images.object(forKey: name(url, cut) as NSString) ?? (cut == .row ? images.object(forKey: name(url, .whole) as NSString) : nil)
  }

  static func read(_ url: URL, _ cut: Cut) async -> UIImage? {
    let name = name(url, cut)
    if let reading = reading[name] { return await reading.value }
    let task = Task { await load(url, cut) }
    reading[name] = task
    let image = await task.value
    reading[name] = nil
    if let image { images.setObject(image, forKey: name as NSString, cost: Int(image.size.width * image.scale * image.size.height * image.scale) * 4) }
    return image
  }

  /// Read, cut and decoded off the main thread, so that a row that scrolls in only has to put it up.
  @concurrent private nonisolated static func load(_ url: URL, _ cut: Cut) async -> UIImage? {
    var request = URLRequest(url: url)
    // One that wasn't there is asked for again as the server says, or he would never have one.
    let had = URLCache.shared.cachedResponse(for: request)?.response as? HTTPURLResponse
    if had?.statusCode == 200 { request.cachePolicy = .returnCacheDataElseLoad }
    guard let (data, response) = try? await session.data(for: request), let image = UIImage(data: data) else { return nil }
    if let said = (response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Date"), let at = try? Date(said, strategy: .http), at.timeIntervalSinceNow < -stands {
      Task(priority: .background) {
        request.cachePolicy = .reloadIgnoringLocalCacheData
        _ = try? await session.data(for: request)
      }
    }
    let longest = max(image.size.width, image.size.height) * image.scale
    guard cut == .row, longest > Cut.most else { return await image.byPreparingForDisplay() }
    let by = Cut.most / longest
    return await image.byPreparingThumbnail(ofSize: CGSize(width: image.size.width * image.scale * by, height: image.size.height * image.scale * by))
  }
}
