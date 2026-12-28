import SwiftUI

/// The icon a page opens with, on its tile. While something is read it stands for that, each coming up as the last goes, as fast
/// as they are read but never too fast to be told apart.
public struct LoadingTile: View {
  private let icon: Icon
  private let isBusy: Bool
  @State private var shown: Icon
  @State private var since = Date.distantPast
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  public init(_ icon: Icon, isBusy: Bool = true) {
    self.icon = icon
    self.isBusy = isBusy
    _shown = State(initialValue: icon)
  }

  public var body: some View {
    ZStack {
      IconImage(shown, size: 30)
        .frame(width: 60, height: 60)
        .id(shown)
        .transition(reduceMotion ? .opacity : .asymmetric(insertion: .move(edge: .bottom), removal: .move(edge: .top)).combined(with: .opacity))
    }
    // One that takes a while is seen to be at it.
    .phaseAnimator(isBusy ? [1, 0.55] : [1]) { icon, light in icon.opacity(light) } animation: { _ in .easeInOut(duration: 0.6) }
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
