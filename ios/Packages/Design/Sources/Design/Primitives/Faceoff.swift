import SwiftUI

/// Which of a `Faceoff`'s sides. Inside it, the enum would carry its type, and a call could not be worked out from its closure.
public enum FaceoffPlace: Sendable { case first, second }

/// Two sides against each other on one card: mirrored round what is between them, or one over the other at the
/// accessibility sizes.
public struct Faceoff<Side: View, Middle: View>: View {
  private let side: (FaceoffPlace) -> Side
  private let middle: Middle
  @Environment(\.dynamicTypeSize) private var size

  public init(@ViewBuilder side: @escaping (FaceoffPlace) -> Side, @ViewBuilder middle: () -> Middle) {
    self.side = side
    self.middle = middle()
  }

  public var body: some View {
    let across = size.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 8)) : AnyLayout(HStackLayout(alignment: .top, spacing: 0))
    across {
      side(.first).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
      middle
      side(.second).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    }
    .multilineTextAlignment(.center)
    .fixedSize(horizontal: false, vertical: true)
  }
}

extension Faceoff where Middle == VersusMark {
  public init(@ViewBuilder side: @escaping (FaceoffPlace) -> Side) { self.init(side: side) { VersusMark() } }
}

/// "vs" in a circle, level with the pictures either side of it.
public struct VersusMark: View {
  @Environment(\.onHero) private var onHero
  @Environment(\.dynamicTypeSize) private var size

  public init() {}

  public var body: some View {
    Text("vs")
      .textRole(.chip)
      .foregroundStyle(onHero ? Color.primary : Color.ink(.detail))
      .frame(width: 36, height: 36)
      .background(onHero ? Color.black.opacity(0.22) : Color.page, in: .circle)
      .padding(.top, size.isAccessibilitySize ? 0 : 16)
      .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
      .accessibilityHidden(true)
  }
}
