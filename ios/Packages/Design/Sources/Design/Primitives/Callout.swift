import SwiftUI

/// The insight card's words among a section's own: something worth doing, or how to work the screen.
public struct Callout: View {
  public enum Kind: Sendable {
    case insight, howTo

    var icon: Icon { self == .insight ? .tip : .info }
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
    HStack(alignment: .firstTextBaseline, spacing: 10) {
      IconImage(kind.icon).toned(.accent).alignmentGuide(.firstTextBaseline) { $0[.bottom] - 5 }.accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 0) {
        VStack(alignment: .leading, spacing: 2) {
          if let title { Text(title).textRole(.rowName) }
          Text(text).textRole(.prose)
        }
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Spoken.sentence([kind.spoken, title, text]))
        .accessibilityAddTraits(.isStaticText)
        if let actionTitle {
          Button(action: action) {
            Text(actionTitle).textRole(.rowName).toned(.accent).frame(minHeight: 44).contentShape(Rectangle())
          }
          .buttonStyle(.row)
        }
      }
    }
    .foregroundStyle(Color.ink(.insight))
    .padding(12)
    .background(Color.ink(.insightFill), in: .rect(cornerRadius: Card.inner, style: .continuous))
  }
}

/// Something the app worked out for you, set among a page's sections: an icon that says what kind of thing it is and a
/// sentence, on a tint of their own hue. The shape is the DRAYMOND site's banner.
public struct InsightCard<Content: View>: View {
  private let icon: Icon
  private let urgent: Bool
  private let content: Content
  @Environment(\.colorSchemeContrast) private var contrast

  /// `urgent` is for what needs somebody soon.
  public init(_ icon: Icon, urgent: Bool = false, @ViewBuilder content: () -> Content) {
    self.icon = icon
    self.urgent = urgent
    self.content = content()
  }

  public var body: some View {
    let shape = RoundedRectangle(cornerRadius: Card.radius, style: .continuous)
    let words = Color.ink(urgent ? .caution : .insight)
    HStack(alignment: .top, spacing: 10) {
      IconImage(icon, size: 24).toned(urgent ? .warn : .accent)
      content.foregroundStyle(words)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(.horizontal, Card.inset + 2)
    .padding(.vertical, Card.inset)
    .background(shape.fill(Color.ink(urgent ? .cautionFill : .insightFill)))
    .overlay(shape.strokeBorder(words, lineWidth: contrast == .increased ? 1 : 0))
    .padding(.horizontal, Card.margin)
    .padding(.bottom, Card.gap)
  }
}
