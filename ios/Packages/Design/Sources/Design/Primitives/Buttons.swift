import SwiftUI

extension View {
  /// A button in the content: words on a soft capsule. `main` is the one a screen is for.
  public func contentAction(main: Bool = false, wide: Bool = false) -> some View { buttonStyle(CapsuleButton(main: main, wide: wide)) }

  /// The one action of a list that is always at hand, floating over it on glass. Only an icon goes in it, so `name` is what VoiceOver says.
  public func floatingAction(_ name: String) -> some View { buttonStyle(FloatingButton()).accessibilityLabel(name) }

  /// A control that is only an icon, among the content.
  public func roundAction(_ name: String) -> some View { buttonStyle(RoundButton()).accessibilityLabel(name) }
}

private struct CapsuleButton: ButtonStyle {
  let main: Bool
  let wide: Bool

  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .textRole(.title)
      .multilineTextAlignment(.center)
      .padding(.horizontal, 18)
      .padding(.vertical, 8)
      .frame(maxWidth: wide ? .infinity : nil, minHeight: 44)
      .modifier(ButtonFill(main: main, destroys: configuration.role == .destructive, shape: RoundedRectangle(cornerRadius: 22, style: .continuous)))
      .pressed(configuration.isPressed)
      .feelsPress(configuration.isPressed)
  }
}

private struct RoundButton: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .frame(width: 44, height: 44)
      .modifier(ButtonFill(main: false, destroys: false, shape: Circle()))
      .pressed(configuration.isPressed)
      .feelsPress(configuration.isPressed)
  }
}

private struct FloatingButton: ButtonStyle {
  @Environment(\.theme) private var theme

  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .foregroundStyle(Ink.onHero)
      .frame(width: 60, height: 60)
      .contentShape(Circle())
      .glassEffect(.regular.tint(Ink.hero.color(in: theme)).interactive(), in: Circle())
      .pressed(configuration.isPressed)
      .feelsPress(configuration.isPressed)
  }
}

/// A button's colours, by what it is on.
private struct ButtonFill<S: InsettableShape>: ViewModifier {
  let main: Bool
  let destroys: Bool
  let shape: S
  @Environment(\.isEnabled) private var isEnabled
  @Environment(\.colorSchemeContrast) private var contrast
  @Environment(\.ground) private var ground

  func body(content: Content) -> some View {
    let filled = main && isEnabled && ground != .hero
    content
      .foregroundStyle(!isEnabled ? Ink.detail : filled ? .onHero : destroys ? .down : .accent)
      .background {
        if destroys, isEnabled, ground != .page { shape.fill(Ink.down.opacity(Wash.pill)) } else { shape.fill(filled ? Ink.hero : ground == .page ? .panel : .accentFill) }
      }
      .overlay { if contrast == .increased, !filled { shape.strokeBorder(Ink.words.opacity(0.5), lineWidth: 1) } }
      .contentShape(shape)
  }
}

/// Glass over the page, which scrolls under it, and a quiet fill on a card, which doesn't.
private struct SegmentTrack: ViewModifier {
  @Environment(\.ground) private var ground

  func body(content: Content) -> some View {
    let shape = RoundedRectangle(cornerRadius: 22, style: .continuous)
    if ground == .page { content.glassEffect(.regular, in: shape) } else { content.background(Ink.words.opacity(0.06), in: shape) }
  }
}

/// The parts of a page, across its width: one is always chosen.
public struct Segments<Value: Hashable>: View {
  private let label: String
  private let options: [(value: Value, title: String)]
  @Binding private var selection: Value
  @Namespace private var space
  @Environment(\.colorSchemeContrast) private var contrast
  @Environment(\.dynamicTypeSize) private var size

  /// `label` names the choice for VoiceOver.
  public init(_ label: String, selection: Binding<Value>, options: [(value: Value, title: String)]) {
    self.label = label
    self.options = options
    _selection = selection
  }

  public var body: some View {
    Group {
      if size.isAccessibilitySize { menu } else { row }
    }
    .foregroundStyle(Ink.words)
    .modifier(SegmentTrack())
    .feels(.tick, selection)
  }

  /// One line of the largest type, where all of them would take half the screen.
  private var menu: some View {
    Menu {
      ForEach(options, id: \.value) { option in
        MenuOption(option.title, isOn: option.value == selection) { selection = option.value }
      }
    } label: {
      HStack(spacing: 8) {
        let chosen = options.first { $0.value == selection }?.title ?? label
        Text(chosen).textRole(.label).lineLimit(1).minimumScaleFactor(0.7)
        Spacer(minLength: 0)
        IconImage(.down, size: 18)
      }
      .padding(.horizontal, 18)
      .frame(maxWidth: .infinity, minHeight: 52)
      .contentShape(Rectangle())
    }
    .accessibilityLabel(label)
    .accessibilityIdentifier("segments")
    .accessibilityValue(options.first { $0.value == selection }?.title ?? "")
  }

  private var row: some View {
    HStack(spacing: 0) {
      ForEach(options, id: \.value) { option in
        Button {
          selection = option.value
        } label: {
          Text(option.title)
            .textRole(.label)
            .lineLimit(1)
            .minimumScaleFactor(0.8)
            .padding(.horizontal, 6)
            .frame(maxWidth: .infinity, minHeight: 36)
            .background {
              if selection == option.value {
                RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Ink.words.opacity(0.1))
                  .overlay { if contrast == .increased { RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(Ink.words, lineWidth: 1) } }
                  .matchedGeometryEffect(id: "chosen", in: space)
              }
            }
            .padding(.vertical, 4)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selection == option.value ? .isSelected : [])
      }
    }
    .padding(.horizontal, 4)
    .motion(.move, value: selection)
    .accessibilityElement(children: .contain)
    .accessibilityLabel(label)
  }
}
