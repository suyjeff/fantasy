import SwiftUI

/// Something the app worked out for you: a sentence, and in a box beside it the one figure it comes to. `urgent` is for what
/// needs you soon.
public struct Banner: View {
  private let icon: Icon?
  private let text: String
  private let stat: String?
  private let unit: String?
  private let urgent: Bool
  @Environment(\.dynamicTypeSize) private var size
  @Environment(\.colorSchemeContrast) private var contrast

  public init(_ text: String, icon: Icon? = nil, stat: String? = nil, unit: String? = nil, urgent: Bool = false) {
    self.text = text
    self.icon = icon
    self.stat = stat
    self.unit = unit
    self.urgent = urgent
  }

  public var body: some View {
    let stacked = size.isAccessibilitySize
    let layout = stacked ? AnyLayout(VStackLayout(spacing: Card.seam)) : AnyLayout(HStackLayout(spacing: Card.seam))
    layout {
      // Over its words at the accessibility sizes, which take the whole width.
      let line = stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(spacing: 10))
      line {
        if let icon { IconImage(icon, size: 20) }
        Text(text).textRole(.detail).fixedSize(horizontal: false, vertical: true)
          .frame(maxWidth: .infinity, alignment: .leading)
      }
      .multilineTextAlignment(.leading)
      .padding(.horizontal, Card.inset)
      .padding(.vertical, 13)
      .frame(maxWidth: .infinity, minHeight: 50, maxHeight: .infinity)
      .modifier(box(first: true, stacked))
      if let stat {
        VStack(spacing: 0) {
          Text(stat).textRole(.figure).contentTransition(.numericText())
          if let unit { Text(unit).textRole(.detail).opacity(0.86) }
        }
        .lineLimit(1)
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
        .frame(minWidth: 80, maxWidth: stacked ? .infinity : nil, maxHeight: .infinity)
        .modifier(box(first: false, stacked))
      }
    }
    .fixedSize(horizontal: false, vertical: true)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Spoken.sentence([text, stat.map { [Spoken.figure($0), unit].compactMap { $0 }.joined(separator: " ") }]))
    .accessibilityAddTraits(.isStaticText)
  }

  private func box(first: Bool, _ stacked: Bool) -> Box {
    let (out, seam): (CGFloat, CGFloat) = (28, 12)
    let alone = stat == nil
    let shape = UnevenRoundedRectangle(
      topLeadingRadius: first ? out : seam, bottomLeadingRadius: alone || first != stacked ? out : seam, bottomTrailingRadius: alone || !first ? out : seam,
      topTrailingRadius: alone || first == stacked ? out : seam, style: .continuous)
    return Box(shape: shape, urgent: urgent, outlined: contrast == .increased)
  }

  private struct Box: ViewModifier {
    let shape: UnevenRoundedRectangle
    let urgent: Bool
    let outlined: Bool

    func body(content: Content) -> some View {
      content
        .foregroundStyle(urgent ? Ink.caution : Ink.insight)
        .background { shape.fill(urgent ? Ink.cautionFill : Ink.insightFill) }
        .overlay { if outlined { shape.strokeBorder(urgent ? Ink.caution : Ink.insight, lineWidth: 1) } }
    }
  }
}
