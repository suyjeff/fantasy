import SwiftUI

/// The one shape of a row in a list: a picture, a name over a line about it, and figures at the end, the last thing on the
/// right. Its figures stand on the same two lines as its words. At the accessibility sizes they go under them.
public struct ListRow<Picture: View, Detail: View, Figures: View>: View {
  private let name: String
  private let note: String?
  private let picture: Picture
  private let detail: Detail
  private let figures: Figures
  @Environment(\.dynamicTypeSize) private var size

  /// `note` is a sentence, across the row under the rest.
  public init(_ name: String, note: String? = nil, @ViewBuilder picture: () -> Picture, @ViewBuilder detail: () -> Detail, @ViewBuilder figures: () -> Figures) {
    self.name = name
    self.note = note
    self.picture = picture()
    self.detail = detail()
    self.figures = figures()
  }

  public var body: some View {
    let across = size.isAccessibilitySize
      ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6)) : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 12))
    HStack(alignment: .top, spacing: 12) {
      picture
      VStack(alignment: .leading, spacing: 4) {
        across {
          VStack(alignment: .leading, spacing: 4) {
            Text(name).textRole(.rowName).lineLimit(size.isAccessibilitySize ? nil : 2).fixedSize(horizontal: false, vertical: true)
            detail
          }
          .frame(maxWidth: .infinity, alignment: .leading)
          VStack(alignment: size.isAccessibilitySize ? .leading : .trailing, spacing: 4) { figures }
            .fixedSize(horizontal: !size.isAccessibilitySize, vertical: false)
        }
        if let note { Text(note).textRole(.rowDetail).foregroundStyle(Color.ink(.detail)).fixedSize(horizontal: false, vertical: true) }
      }
    }
    .multilineTextAlignment(.leading)
    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
  }
}

extension ListRow where Detail == RowNote? {
  /// A line of plain words, or none.
  public init(_ name: String, detail: String?, note: String? = nil, @ViewBuilder picture: () -> Picture, @ViewBuilder figures: () -> Figures) {
    self.init(name, note: note, picture: picture, detail: { detail.map { RowNote($0) } }, figures: figures)
  }
}

/// A row's second line.
public struct RowNote: View {
  private let text: String

  public init(_ text: String) { self.text = text }

  public var body: some View {
    Text(Wrap.facts(text)).textRole(.rowDetail).foregroundStyle(Color.ink(.detail)).fixedSize(horizontal: false, vertical: true)
  }
}

/// A row's figure, and the quieter one under it.
public struct RowFigures: View {
  private let main: String
  private let under: String?
  private let tone: Tone

  public init(_ main: String, under: String? = nil, tone: Tone = .neutral) {
    self.main = main
    self.under = under
    self.tone = tone
  }

  public var body: some View {
    Text(main).textRole(.rowFigure).toned(tone).lineLimit(1)
    if let under { Text(under).textRole(.detailFigure).foregroundStyle(Color.ink(.detail)).lineLimit(1) }
  }
}
