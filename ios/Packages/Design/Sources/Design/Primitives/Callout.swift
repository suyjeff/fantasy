import SwiftUI

/// A note in the page's flow, on a tinted row: something worth doing, or how to work the screen.
public struct Callout: View {
  public enum Kind: Sendable {
    case insight, howTo

    var icon: Icon { self == .insight ? .bulb : .info }
    var spoken: String { self == .insight ? "Insight" : "How to" }
  }

  private let kind: Kind
  private let title: String?
  private let text: String
  private let actionTitle: String?
  private let action: @MainActor () -> Void

  public init(_ kind: Kind, title: String? = nil, _ text: String) {
    self.init(kind, title: title, text, actionTitle: nil) {}
  }

  public init(_ kind: Kind, title: String? = nil, _ text: String, actionTitle: String?, action: @escaping @MainActor () -> Void) {
    self.kind = kind
    self.title = title
    self.text = text
    self.actionTitle = actionTitle
    self.action = action
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack(alignment: .firstTextBaseline, spacing: 10) {
        IconImage(kind.icon).toned(.accent).alignmentGuide(.firstTextBaseline) { $0[.bottom] - 4 }
        VStack(alignment: .leading, spacing: 2) {
          if let title { Text(title).textRole(.rowName) }
          Text(text).textRole(.rowDetail)
        }
        .fixedSize(horizontal: false, vertical: true)
        Spacer(minLength: 0)
      }
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(Spoken.sentence([kind.spoken, title, text]))
      .accessibilityAddTraits(.isStaticText)
      if let actionTitle {
        Button(action: action) {
          Text(actionTitle).textRole(.rowName).toned(.accent).frame(minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
      }
    }
    .padding(12)
    .washed(.accent, radius: 10)
  }
}
