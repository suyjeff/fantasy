import SwiftUI

/// The one shape of a row: a picture, a name over a line about it, and figures at the end, the last thing on the right. Yours
/// is filled. At the accessibility sizes its figures go under its words.
public struct ListRow<Picture: View, Detail: View, Figures: View>: View {
  private let name: String
  private let place: Int?
  private let note: String?
  private let mine: Bool
  private let picture: Picture
  private let detail: Detail
  private let figures: Figures
  @ScaledMetric(relativeTo: .body) private var places = 22.0
  @Environment(\.dynamicTypeSize) private var size

  /// `place` is where it stands among the others. `note` is a sentence the app worked out, under them.
  public init(
    _ name: String, place: Int? = nil, note: String? = nil, mine: Bool = false, @ViewBuilder picture: () -> Picture, @ViewBuilder detail: () -> Detail,
    @ViewBuilder figures: () -> Figures
  ) {
    self.name = name
    self.place = place
    self.note = note
    self.mine = mine
    self.picture = picture()
    self.detail = detail()
    self.figures = figures()
  }

  public var body: some View {
    if mine {
      row.padding(.horizontal, 14)
        .ground(.hero, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
        .padding(.horizontal, -14)
        .padding(.vertical, 2)
    } else {
      row
    }
  }

  private var row: some View {
    let across = size.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout(alignment: note == nil ? .center : .top, spacing: 12))
    // The words get the whole width of the card at the accessibility sizes, so that none is broken in two.
    let whole = size.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6)) : AnyLayout(HStackLayout(alignment: note == nil ? .center : .top, spacing: 12))
    return whole {
      // Without either there is no room kept for them.
      if place != nil || Picture.self != EmptyView.self {
        HStack(spacing: 12) {
          if let place {
            Text("\(place)").textRole(.figure).foregroundStyle(Ink.detail).lineLimit(1).fixedSize().frame(minWidth: places)
              .frame(maxHeight: note == nil && !size.isAccessibilitySize ? .infinity : nil)
          }
          picture
        }
      }
      across {
        VStack(alignment: .leading, spacing: 0) {
          Text(name).textRole(.body).nameLines(name, size.isAccessibilitySize ? nil : 2)
          detail
          if let note {
            HStack(alignment: .firstTextBaseline, spacing: 5) {
              IconImage(.note, size: 14, relativeTo: .footnote).alignmentGuide(.firstTextBaseline) { $0[.bottom] - 2 }
              Text(note).fixedSize(horizontal: false, vertical: true)
            }
            .textRole(.detail)
            .foregroundStyle(Ink.insight)
            .padding(.top, 3)
          }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        // Beside the name, and never over the note, which stops short of them.
        VStack(alignment: size.isAccessibilitySize ? .leading : .trailing, spacing: 0) { figures }
          .frame(minHeight: note == nil || size.isAccessibilitySize ? nil : 40)
          .fixedSize(horizontal: !size.isAccessibilitySize, vertical: false)
          .layoutPriority(1)
      }
    }
    .multilineTextAlignment(.leading)
    .padding(.vertical, 8)
    .frame(maxWidth: .infinity, minHeight: 60, alignment: .leading)
  }
}

extension View {
  /// A name's lines. One that is a single long word is shortened, not broken.
  public func nameLines(_ name: String, _ most: Int?) -> some View { lineLimit(name.contains(where: \.isWhitespace) ? most : 1) }
}

extension ListRow where Detail == RowNote? {
  /// A line of plain words, or none.
  public init(
    _ name: String, place: Int? = nil, detail: String?, note: String? = nil, mine: Bool = false, @ViewBuilder picture: () -> Picture, @ViewBuilder figures: () -> Figures
  ) {
    self.init(name, place: place, note: note, mine: mine, picture: picture, detail: { detail.map { RowNote($0) } }, figures: figures)
  }
}

/// A row's second line.
public struct RowNote: View {
  private let text: String
  @Environment(\.dynamicTypeSize) private var size

  public init(_ text: String) { self.text = text }

  public var body: some View {
    Text(Wrap.facts(text)).textRole(.detail).foregroundStyle(Ink.detail).lineLimit(size.isAccessibilitySize ? nil : 2)
  }
}

/// A row's figure with its unit after it, or a quieter figure under it.
public struct RowFigures: View {
  private let main: String
  private let unit: String?
  private let under: String?
  private let tone: Tone

  public init(_ main: String, unit: String? = nil, under: String? = nil, tone: Tone = .neutral) {
    self.main = main
    self.unit = unit
    self.under = under
    self.tone = tone
  }

  public var body: some View {
    WithUnit(main, unit, tone: tone)
    if let under { Text(under).textRole(.smallFigure, quiet: true).foregroundStyle(Ink.detail).lineLimit(1) }
  }
}

/// A row that is a label and its figure, with the unit after it.
public struct FigureRow: View {
  private let label: String
  private let value: String
  private let unit: String?
  private let tone: Tone
  @Environment(\.dynamicTypeSize) private var size

  public init(_ label: String, _ value: String, unit: String? = nil, tone: Tone = .neutral) {
    self.label = label
    self.value = value
    self.unit = unit
    self.tone = tone
  }

  public var body: some View {
    Group {
      if size.isAccessibilitySize {
        // One over the other where they don't fit, so that no word is broken in two.
        ViewThatFits(in: .horizontal) {
          across.lineLimit(1)
          VStack(alignment: .leading, spacing: 2) { words }.frame(maxWidth: .infinity, alignment: .leading)
        }
      } else {
        across
      }
    }
    .frame(minHeight: 44)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Spoken.sentence([label, [Spoken.figure(value), unit].compactMap { $0 }.joined(separator: " ")]))
  }

  private var across: some View {
    HStack(alignment: .firstTextBaseline, spacing: 12) {
      name
      Spacer(minLength: 0)
      WithUnit(value, unit, tone: tone)
    }
  }

  @ViewBuilder private var words: some View {
    name
    WithUnit(value, unit, tone: tone)
  }

  private var name: some View { Text(label).textRole(.body).fixedSize(horizontal: false, vertical: true) }
}

/// A figure and its unit on one line.
public struct WithUnit: View {
  private let value: String
  private let unit: String?
  private let role: TypeRole
  private let tone: Tone

  public init(_ value: String, _ unit: String?, role: TypeRole = .figure, tone: Tone = .neutral) {
    self.value = value
    self.unit = unit
    self.role = role
    self.tone = tone
  }

  public var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 4) {
      Text(value).textRole(role).toned(tone).contentTransition(.numericText())
      if let unit { Text(unit).textRole(.detail).foregroundStyle(Ink.detail) }
    }
    .lineLimit(1)
    .fixedSize()
  }
}
