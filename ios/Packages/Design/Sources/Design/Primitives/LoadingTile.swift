import SwiftUI

/// The icon a page opens with, on its tile. While something is read it stands for that, each coming up as the last goes, as fast
/// as they are read but never too fast to be told apart. How far along it is, `LoadingBar` says.
public struct LoadingTile: View {
  private let icon: Icon
  @State private var shown: Icon
  @State private var since = Date.distantPast
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  public init(_ icon: Icon) {
    self.icon = icon
    _shown = State(initialValue: icon)
  }

  public var body: some View {
    ZStack {
      IconImage(shown, size: 30)
        .frame(width: 60, height: 60)
        .id(shown)
        .transition(reduceMotion ? .opacity : .asymmetric(insertion: .move(edge: .bottom), removal: .move(edge: .top)).combined(with: .opacity))
    }
    .foregroundStyle(Ink.onHero)
    .frame(width: 60, height: 60)
    .background(Ink.hero)
    .clipShape(.rect(cornerRadius: 20, style: .continuous))
    .dynamicTypeSize(...DynamicTypeSize.large)
    .accessibilityHidden(true)
    .task(id: icon) {
      guard icon != shown else { return }
      let wait = 0.18 - Date.now.timeIntervalSince(since)
      if wait > 0 { guard (try? await Task.sleep(for: .seconds(wait))) != nil else { return } }
      since = .now
      withAnimation(reduceMotion ? .fade : .move) { shown = icon }
    }
  }
}

/// How much of something has been read. It is quick to where a step begins, and then slower and slower toward the next one, so
/// that it is never still and never there before its time. It doesn't go back.
public struct LoadingBar: View {
  private let share: Double
  @State private var shown = 0.02
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  /// `share` is how much of it was done when this step began.
  public init(_ share: Double) { self.share = share }

  public var body: some View {
    Capsule().fill(Ink.words.opacity(0.13))
      .overlay(alignment: .leading) {
        GeometryReader { space in Capsule().fill(Ink.accent).frame(width: max(space.size.height, space.size.width * shown)) }
      }
      .frame(height: 8)
      .accessibilityHidden(true)
      .onChange(of: share, initial: true) {
        let next = min(0.97, share + 0.09)
        guard next > shown else { return }
        withAnimation(reduceMotion ? .easeOut(duration: 0.3) : .timingCurve(0.1, 0.8, 0.2, 1, duration: 2.4)) { shown = next }
      }
  }
}
