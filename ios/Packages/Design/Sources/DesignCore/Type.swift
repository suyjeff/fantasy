/// A weight the fonts are cut in.
public enum FontWeight: Int, CaseIterable, Sendable {
  case regular = 400, medium = 500, semibold = 600, bold = 700

  /// One step up, for Bold Text: iOS thickens its own font but leaves ours to us.
  public var heavier: FontWeight { FontWeight(rawValue: rawValue + 100) ?? .bold }

  var name: String {
    switch self {
    case .regular: "Regular"
    case .medium: "Medium"
    case .semibold: "SemiBold"
    case .bold: "Bold"
    }
  }
}

/// The faces the app is set in: Allo at its roundest, drawn for reading sizes or for large ones, and MonoLisa for figures. MonoLisa
/// is bought by the person who builds the app and is not in the repository (ios/scripts/monolisa.py), so without its files figures
/// are Allo's.
public enum FontFace: CaseIterable, Sendable {
  case text, display, mono

  /// The PostScript name iOS finds a face by, which is also its file's name.
  public func postScriptName(_ weight: FontWeight) -> String {
    switch self {
    case .text: "AlloText-\(weight.name)"
    case .display: "AlloDisplay-\(weight.name)"
    // It has no weight between medium and bold.
    case .mono: "MonoLisa-\(weight.rawValue >= 600 ? "Bold" : weight.name)"
    }
  }

  public static var files: [String] { [.text, .display].flatMap { (face: FontFace) in FontWeight.allCases.map(face.postScriptName) } }
  /// Those that may not be there.
  public static let bought = ["MonoLisa-Regular", "MonoLisa-Medium", "MonoLisa-Bold"]
}

/// The type table, and nothing else sets a size.
public enum TypeRole: CaseIterable, Sendable {
  /// The score of the matchup a screen is about, and one in a smaller pair.
  case score, smallScore
  case screenTitle
  /// A name as large as a sheet can hold it.
  case poster
  /// The one name a page celebrates.
  case banner
  /// A card's title, a tray's, and a name that heads something.
  case title
  /// A name in a row, and the figure at its end.
  case name, figure
  /// A figure that decides something, larger than a row's.
  case lead
  /// The line under a name, and a figure in it.
  case detail, detailFigure
  /// A sentence that is read and not scanned.
  case prose
  /// Names where two or three share a width.
  case compact
  /// What a finger works.
  case button
  /// A short word in a pill.
  case pill
  /// Units and the smallest labels.
  case unit
  /// Under a chart, and on a picture's corner.
  case mark

  /// The system text style a role grows with.
  public enum Style: Sendable { case largeTitle, title, title2, title3, headline, body, callout, subheadline, footnote, caption, caption2 }

  public var face: FontFace {
    switch self {
    case .score, .smallScore, .screenTitle, .poster, .banner: .display
    case .figure, .lead, .detailFigure: .mono
    case .title, .name, .detail, .prose, .compact, .button, .pill, .unit, .mark: .text
    }
  }

  public var weight: FontWeight {
    switch self {
    case .mark: .bold
    case .poster, .screenTitle, .banner, .score, .smallScore, .title, .button, .pill, .lead: .semibold
    case .name, .figure, .compact: .medium
    case .prose, .detail, .detailFigure, .unit: .regular
    }
  }

  public var size: Double {
    switch self {
    case .score: 44
    case .poster: 42
    case .screenTitle: 34
    case .banner: 32
    case .smallScore: 24
    case .lead: 20
    case .figure: 17.5
    case .title, .name: 17
    case .button: 16
    case .prose, .compact: 15
    case .detail: 14
    case .detailFigure, .pill: 13
    case .unit: 12
    case .mark: 11
    }
  }

  public var style: Style {
    switch self {
    case .score, .screenTitle, .poster, .banner: .largeTitle
    case .smallScore: .title2
    case .lead: .title3
    case .title: .headline
    case .name, .figure: .body
    case .button: .callout
    case .prose, .compact: .subheadline
    case .detail, .detailFigure, .pill: .footnote
    case .unit: .caption
    case .mark: .caption2
    }
  }

  /// Digits all one width: a changing score doesn't shift, and figures over one another line up. Allo's differ unless asked.
  public var isFigure: Bool { face == .mono || self == .score || self == .smallScore }
}
