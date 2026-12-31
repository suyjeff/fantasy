import SwiftUI

/// The icon a page opens with, on its tile. While something is read it stands for that, each growing out of the last, as fast as
/// they are read but never too fast to be told apart. It is all there is to see of a wait, so what is being read is `said`.
public struct LoadingTile: View {
  private let icon: Icon
  private let said: String?
  @State private var shown: Icon
  @State private var since = Date.distantPast
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  public init(_ icon: Icon, said: String? = nil) {
    self.icon = icon
    self.said = said
    _shown = State(initialValue: icon)
  }

  public var body: some View {
    ZStack {
      IconImage(shown, size: 30).centered()
        .frame(width: 60, height: 60)
        .id(shown)
        .transition(reduceMotion ? .opacity : .morph)
    }
    .foregroundStyle(Ink.onHero)
    .frame(width: 60, height: 60)
    .background(Ink.hero)
    .clipShape(.rect(cornerRadius: 20, style: .continuous))
    .dynamicTypeSize(...DynamicTypeSize.large)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(said ?? "")
    .accessibilityAddTraits([.isStaticText, .updatesFrequently])
    .accessibilityHidden(said == nil)
    .task(id: icon) {
      guard icon != shown else { return }
      let wait = 1 - Date.now.timeIntervalSince(since)
      if wait > 0 { guard (try? await Task.sleep(for: .seconds(wait))) != nil else { return } }
      since = .now
      withAnimation(reduceMotion ? .fade : .swap) { shown = icon }
    }
  }
}
