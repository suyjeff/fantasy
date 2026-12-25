import SwiftUI

/// One of a few exclusive options that each need a line of explaining: a menu with that line under every title.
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
  @Binding private var selection: Value

  public init(_ label: String, selection: Binding<Value>, options: [Option]) {
    self.label = label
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
          if option.id == selection { Image(systemName: "checkmark") }
        }
      }
    } label: {
      HStack(spacing: 6) {
        Text(current).textRole(.rowName).multilineTextAlignment(.leading)
        Image(systemName: "chevron.up.chevron.down").imageScale(.small)
      }
      .toned(.accent)
      .frame(minHeight: 44)
      .contentShape(Rectangle())
    }
    .accessibilityLabel(label)
    .accessibilityValue(current)
    .sensoryFeedback(.tick, trigger: selection)
  }

  private var current: String { options.first { $0.id == selection }?.title ?? label }
}
