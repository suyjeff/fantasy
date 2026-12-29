import SwiftUI

/// How a menu's choice is written.
public enum MenuLook: Sendable {
  /// A chip among a list's filters.
  case chip
  /// Words at a row's end or a card's, which already say what is chosen.
  case words
  /// What a setting is set to, as large as its name.
  case value
}

/// One of a few exclusive options, some with a line of explaining, opened as a menu.
public struct OptionMenu<Value: Hashable>: View {
  public struct Option: Identifiable {
    public let id: Value
    let title: String
    let detail: String?

    public init(_ id: Value, _ title: String, detail: String? = nil) {
      self.id = id
      self.title = title
      self.detail = detail
    }
  }

  private let label: String
  private let options: [Option]
  private let look: MenuLook
  @Binding private var selection: Value

  public init(_ label: String, selection: Binding<Value>, options: [Option], look: MenuLook = .chip) {
    self.label = label
    self.look = look
    self.options = options
    _selection = selection
  }

  public var body: some View {
    Menu {
      ForEach(options) { option in
        MenuOption(option.title, detail: option.detail, isOn: option.id == selection) { selection = option.id }
      }
    } label: {
      switch look {
      case .chip: MenuChip(current)
      case .words: MenuWords(current)
      case .value: MenuWords(current, role: .body)
      }
    }
    .modifier(InLine(isOn: look != .chip))
    .accessibilityLabel(label)
    .accessibilityValue(current)
    .feels(.tick, selection)
  }

  private var current: String { options.first { $0.id == selection }?.title ?? label }
}

/// One line of a menu where one is always chosen. The system's own check says which to VoiceOver too: a line with a picture
/// of ours was left out of what it reads.
public struct MenuOption: View {
  private let title: String
  private let detail: String?
  private let isOn: Bool
  private let choose: () -> Void

  public init(_ title: String, detail: String? = nil, isOn: Bool, choose: @escaping () -> Void) {
    self.title = title
    self.detail = detail
    self.isOn = isOn
    self.choose = choose
  }

  public var body: some View {
    Toggle(isOn: Binding { isOn } set: { _ in choose() }) {
      Text(title)
      if let detail { Text(detail) }
    }
  }
}

/// A menu's label among filters: what is chosen and an arrow. Filled when it narrows the list.
public struct MenuChip: View {
  private let title: String
  private let on: Bool
  @Environment(\.colorSchemeContrast) private var contrast

  public init(_ title: String, on: Bool = false) {
    self.title = title
    self.on = on
  }

  public var body: some View {
    let shape = RoundedRectangle(cornerRadius: 16, style: .continuous)
    HStack(spacing: 4) {
      Text(title).textRole(.label).multilineTextAlignment(.leading)
      IconImage(.down, size: 14, relativeTo: .footnote).opacity(0.7)
    }
    .foregroundStyle(on ? Ink.onHero : .words)
    .padding(.leading, 13)
    .padding(.trailing, 9)
    .padding(.vertical, 4)
    .frame(minHeight: 32)
    // A shade of the page: as white as a card it would be one of them.
    .background { if on { shape.fill(Ink.hero) } else { shape.fill(Ink.words.opacity(0.08)) } }
    .overlay { if contrast == .increased { shape.strokeBorder(Ink.words.opacity(0.5), lineWidth: 1) } }
    .frame(minHeight: 44)
    .contentShape(Rectangle())
  }
}

/// Something to do, among the filters.
public struct ActionChip: View {
  private let title: String

  public init(_ title: String) { self.title = title }

  public var body: some View {
    Text(title).textRole(.label)
      .foregroundStyle(Ink.onHero)
      .padding(.horizontal, 13)
      .padding(.vertical, 4)
      .frame(minHeight: 32)
      .background(Ink.hero, in: .rect(cornerRadius: 16, style: .continuous))
      .frame(minHeight: 44)
      .contentShape(Rectangle())
  }
}

/// A menu's label where a card's figures are named, or a setting's value is.
public struct MenuWords: View {
  private let title: String
  private let role: TypeRole

  public init(_ title: String, role: TypeRole = .label) { (self.title, self.role) = (title, role) }

  public var body: some View {
    HStack(spacing: 4) {
      Text(title).textRole(role).morphs(title).multilineTextAlignment(.trailing)
      IconImage(.down, size: role == .label ? 14 : 17, relativeTo: .footnote)
    }
    .foregroundStyle(Ink.accent)
    .padding(.vertical, InLine.reach)
    .padding(.leading, InLine.reach)
    .contentShape(Rectangle())
  }
}

/// A menu of `MenuWords`: as tall as a finger, in a line no taller than its words. On the menu, whose own bounds are what
/// a finger and VoiceOver get.
private struct InLine: ViewModifier {
  static let reach: CGFloat = 14
  let isOn: Bool

  func body(content: Content) -> some View { content.padding([.vertical, .leading], isOn ? -Self.reach : 0) }
}

extension View {
  /// For a menu made with `MenuWords`, so that it takes no more room in its line than the words do.
  public func menuInLine() -> some View { modifier(InLine(isOn: true)) }
}

/// What narrows a list, in one row. When it is wider than the phone it scrolls sideways, to the screen's edge.
public struct FilterRow<Content: View>: View {
  private let content: Content

  public init(@ViewBuilder content: () -> Content) { self.content = content() }

  public var body: some View {
    ScrollView(.horizontal) {
      HStack(spacing: 8) { content }
    }
    .scrollIndicators(.hidden)
    .scrollBounceBehavior(.basedOnSize, axes: .horizontal)
    .scrollClipDisabled()
  }
}
