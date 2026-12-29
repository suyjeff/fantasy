/// The weights the app is set in. Bold is only ever Bold Text's.
public enum FontWeight: Int, CaseIterable, Sendable {
  case regular = 400, semibold = 600, bold = 700

  /// One step up, for Bold Text: iOS thickens its own font but leaves ours to us.
  public var heavier: FontWeight { self == .regular ? .semibold : .bold }

  var name: String {
    switch self {
    case .regular: "Regular"
    case .semibold: "SemiBold"
    case .bold: "Bold"
    }
  }
}

/// The faces the app is set in: Allo at its roundest, and MonoLisa for figures in rows. MonoLisa is bought by the person who
/// builds the app and is not in the repository (ios/scripts/monolisa.py), so without its files figures are Allo's.
public enum FontFace: CaseIterable, Sendable {
  case text, mono

  /// The PostScript name iOS finds a face by, which is also its file's name.
  public func postScriptName(_ weight: FontWeight) -> String {
    switch self {
    case .text: "AlloText-\(weight.name)"
    // It is wider and darker than Allo: its medium stands beside Allo's semibold.
    case .mono: "MonoLisa-\(weight == .semibold ? "Medium" : weight.name)"
    }
  }

  public static var files: [String] { FontWeight.allCases.map(FontFace.text.postScriptName) }
  /// Those that may not be there.
  public static let bought = FontWeight.allCases.map(FontFace.mono.postScriptName)
}

/// The type table: four sizes in two weights, and nothing else sets one. Each size has one job, so a new thing on a screen is one
/// of these and not a size of its own. Letters drawn inside a shape (initials, an injury's letter, "vs") are part of the shape.
public enum TypeRole: CaseIterable, Sendable {
  /// 32: the one thing a screen is about. A page's name, a player's, a matchup's two scores, a champion.
  case hero
  /// 24: the number a card is about, where there are several cards.
  case large
  /// 17, semibold: what names a card or a sheet, and what a finger works.
  case title
  /// 17: names in rows, and sentences.
  case body
  /// 17, in the mono: a row's figure.
  case figure
  /// 14: the line under a name, units, and names where two share a row.
  case detail
  /// 14, semibold: a status, and what names one of two halves.
  case label
  /// 14, in the mono: a figure beside or under one of those.
  case smallFigure

  /// The system text style a role grows with.
  public enum Style: Sendable { case largeTitle, title2, body, footnote }

  public var face: FontFace { self == .figure || self == .smallFigure ? .mono : .text }

  public var weight: FontWeight { self == .body || self == .detail ? .regular : .semibold }

  public var size: Double {
    switch self {
    case .hero: 32
    case .large: 24
    case .title, .body, .figure: 17
    case .detail, .label, .smallFigure: 14
    }
  }

  public var style: Style {
    switch self {
    case .hero: .largeTitle
    case .large: .title2
    case .title, .body, .figure: .body
    case .detail, .label, .smallFigure: .footnote
    }
  }

  /// Digits all one width, so that figures over one another line up. Not the large ones, which stand alone: Allo's even digits
  /// have a foot on the 1 and a narrow 3, which in "Week 13" look like another typeface.
  public var isFigure: Bool { face == .mono }
}
