import SwiftUI

extension View {
  /// A button in the content: words on a capsule. `main` is the one a screen is for, and the only one that is glass, as what
  /// floats is: every other is flat.
  public func contentAction(main: Bool = false, wide: Bool = false) -> some View { buttonStyle(CapsuleButton(main: main, wide: wide)) }

  /// The same beside a title, no taller than the title's line looks: a finger has more room than it draws.
  public func smallAction() -> some View { buttonStyle(SmallButton()) }

  /// The main button in it is solid too, as on a surface that is glass itself.
  public func flatActions(_ isFlat: Bool = true) -> some View { environment(\.isFlat, isFlat) }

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

private struct SmallButton: ButtonStyle {
  @ScaledMetric(relativeTo: .footnote) private var height = 32.0
  private static let reach: CGFloat = 6

  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .textRole(.label)
      .lineLimit(1)
      .padding(.horizontal, 13)
      .frame(minHeight: height)
      .modifier(ButtonFill(main: false, destroys: false, shape: Capsule()))
      .pressed(configuration.isPressed)
      .feelsPress(configuration.isPressed)
      .padding(.vertical, Self.reach)
      .contentShape(Rectangle())
      .padding(.vertical, -Self.reach)
  }
}

private struct RoundButton: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      // The circle stays one size, so what is in it stops growing where it would touch the edge.
      .dynamicTypeSize(...DynamicTypeSize.xLarge)
      .frame(width: 44, height: 44)
      .modifier(ButtonFill(main: false, destroys: false, shape: Circle()))
      .pressed(configuration.isPressed)
      .feelsPress(configuration.isPressed)
  }
}

private struct FloatingButton: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .foregroundStyle(Ink.onHero)
      .dynamicTypeSize(...DynamicTypeSize.xLarge)
      .frame(width: 60, height: 60)
      .contentShape(Circle())
      .modifier(TintedGlass(tint: .hero, shape: Circle()))
      .pressed(configuration.isPressed)
      .feelsPress(configuration.isPressed)
  }
}

/// Glass in one of the theme's colours, which answers to a finger. The solid one has light along its top edge.
struct TintedGlass<S: InsettableShape>: ViewModifier {
  let tint: Ink
  let shape: S
  @Environment(\.theme) private var theme
  @Environment(\.ground) private var ground
  @Environment(\.colorScheme) private var scheme
  @Environment(\.colorSchemeContrast) private var contrast

  func body(content: Content) -> some View {
    let color = tint.color(in: theme, Look(dark: scheme == .dark, high: contrast == .increased), on: ground)
    content
      .glassEffect(.regular.tint(color).interactive(), in: shape)
      .overlay {
        if tint == .hero, contrast != .increased {
          shape.strokeBorder(LinearGradient(colors: [.white.opacity(0.5), .white.opacity(0.06)], startPoint: .top, endPoint: .bottom), lineWidth: 1).allowsHitTesting(false)
        }
      }
  }
}

private struct IsFlat: EnvironmentKey { static let defaultValue = false }

extension EnvironmentValues {
  /// Whether a button is a solid fill.
  fileprivate var isFlat: Bool {
    get { self[IsFlat.self] }
    set { self[IsFlat.self] = newValue }
  }
}

extension View {
  /// A bar that floats over the page, as round as a button and what is around it. Its buttons are solid, but for one that is
  /// told otherwise: the way out.
  public func glassBar() -> some View {
    flatActions().glassEffect(.regular, in: RoundedRectangle(cornerRadius: 28, style: .continuous))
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
  @Environment(\.isFlat) private var isFlat

  func body(content: Content) -> some View {
    let filled = main && isEnabled && !ground.isFilled
    // The accent is for the main one. The others are white on the page, and a shade of the words on a card.
    let fill = filled ? Ink.hero : ground == .page ? .panel : .box
    let words = content.foregroundStyle(!isEnabled ? Ink.detail : filled ? .onHero : destroys ? .down : .words)
    Group {
      if destroys, isEnabled, ground != .page {
        words.background(Ink.down.opacity(Wash.pill), in: shape)
      } else if isEnabled, main, !isFlat {
        words.modifier(TintedGlass(tint: fill, shape: shape))
      } else {
        words.background(filled || ground == .page || ground.isFilled ? AnyShapeStyle(fill) : AnyShapeStyle(Ink.words.opacity(0.08)), in: shape)
      }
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
