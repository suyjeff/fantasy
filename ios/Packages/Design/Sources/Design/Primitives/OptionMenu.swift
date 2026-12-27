import SwiftUI

/// One of a few exclusive options, some with a line of explaining: a chip that opens them as a menu. A setting's is plain
/// words, since its row already holds it.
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
  private let plain: Bool
  @Binding private var selection: Value

  public init(_ label: String, selection: Binding<Value>, options: [Option], plain: Bool = false) {
    self.label = label
    self.plain = plain
    self.options = options
    _selection = selection
  }

  public var body: some View {
    Menu {
      ForEach(options) { option in
        Button {
          selection = option.id
        } label: {
          Text(option.title)
          if let detail = option.detail { Text(detail) }
          if option.id == selection { Image(Icon.check) }
        }
      }
    } label: {
      if plain {
        HStack(spacing: 4) {
          Text(current).textRole(.rowName).multilineTextAlignment(.leading)
          IconImage(.choose, size: 18)
        }
        .toned(.accent)
        .frame(minHeight: 44)
        .contentShape(Rectangle())
      } else {
        MenuChip(current)
      }
    }
    .accessibilityLabel(label)
    .accessibilityValue(current)
    .sensoryFeedback(.tick, trigger: selection)
  }

  private var current: String { options.first { $0.id == selection }?.title ?? label }
}

/// A menu's label: what is chosen and an arrow, on a soft fill. The shape is the DRAYMOND site's filter.
public struct MenuChip: View {
  private let title: String
  @Environment(\.colorSchemeContrast) private var contrast

  public init(_ title: String) { self.title = title }

  public var body: some View {
    let shape = RoundedRectangle(cornerRadius: 12, style: .continuous)
    HStack(spacing: 6) {
      Text(title).textRole(.chip).multilineTextAlignment(.leading)
      IconImage(.down, size: 14, relativeTo: .subheadline).foregroundStyle(Color.ink(.detail))
    }
    .foregroundStyle(Color.primary)
    .padding(.horizontal, 12)
    .padding(.vertical, 6)
    .frame(minHeight: 40)
    .background(shape.fill(Color.fill))
    .overlay(shape.strokeBorder(Color.primary.opacity(0.5), lineWidth: contrast == .increased ? 1 : 0))
    .frame(minHeight: 44)
    .contentShape(Rectangle())
  }
}

/// What narrows a list, in one row. When it is wider than the phone it scrolls sideways, to the screen's edge.
public struct FilterRow<Content: View>: View {
  private let content: Content

  public init(@ViewBuilder content: () -> Content) { self.content = content() }

  public var body: some View {
    ScrollView(.horizontal) {
      HStack(spacing: 6) { content }
    }
    .scrollIndicators(.hidden)
    .scrollBounceBehavior(.basedOnSize, axes: .horizontal)
    .scrollClipDisabled()
  }
}
