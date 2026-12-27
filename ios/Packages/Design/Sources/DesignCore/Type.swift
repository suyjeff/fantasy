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

/// The faces scripts/fonts.sh cuts.
public enum FontFace: CaseIterable, Sendable {
  /// Allo drawn for reading sizes.
  case text
  /// Allo drawn for large sizes.
  case display
  /// Maple Mono, for figures that line up.
  case mono

  public var weights: [FontWeight] {
    self == .mono ? [.regular, .medium, .semibold] : FontWeight.allCases
  }

  /// The PostScript name iOS finds a face by, which is also its file's name.
  public func postScriptName(_ weight: FontWeight) -> String {
    let weight = weights.contains(weight) ? weight : .semibold
    return switch self {
    case .text: "AlloText-\(weight.name)"
    case .display: "AlloDisplay-\(weight.name)"
    case .mono: "MapleMono-\(weight.name)"
    }
  }

  public static var files: [String] { allCases.flatMap { face in face.weights.map(face.postScriptName) } }
  /// The ends of Allo's roundness range, which only the gallery's taste page shows.
  public static let tasteFiles = [
    "AlloTextRound0-Regular", "AlloTextRound100-Regular", "AlloDisplayRound0-SemiBold", "AlloDisplayRound100-SemiBold",
  ]
}

/// The type table in plans/ios/PLAN.md, section 8, and nothing else sets a size.
public enum TypeRole: CaseIterable, Sendable {
  case heroScore, screenTitle, trayTitle, rowName, rowFigure, rowDetail, detailFigure, sectionHeader, axis, tag
  /// A stat tile's figure: between the hero score and a row's.
  case statFigure
  /// A sentence that is read and not scanned.
  case prose
  /// What a chip says: small enough for three side by side on a phone.
  case chip

  /// The system text style a role grows with.
  public enum Style: Sendable { case largeTitle, title2, title3, headline, body, subheadline, footnote, caption2 }

  public var face: FontFace {
    switch self {
    case .heroScore, .screenTitle: .display
    case .rowFigure, .detailFigure, .axis, .statFigure: .mono
    case .trayTitle, .rowName, .rowDetail, .sectionHeader, .tag, .chip, .prose: .text
    }
  }

  public var weight: FontWeight {
    switch self {
    case .screenTitle: .bold
    case .heroScore, .trayTitle, .sectionHeader, .tag: .semibold
    case .statFigure, .rowName: .medium
    case .prose, .rowFigure, .rowDetail, .detailFigure, .axis, .chip: .regular
    }
  }

  public var size: Double {
    switch self {
    case .heroScore: 44
    case .screenTitle: 34
    case .statFigure: 22
    case .trayTitle: 20
    case .rowName, .rowFigure, .sectionHeader: 17
    case .prose: 16
    case .chip: 15
    case .rowDetail, .detailFigure: 13
    case .axis, .tag: 11
    }
  }

  public var style: Style {
    switch self {
    case .heroScore, .screenTitle: .largeTitle
    case .statFigure: .title2
    case .trayTitle: .title3
    case .sectionHeader: .headline
    case .rowName, .rowFigure: .body
    case .prose: .body
    case .chip: .subheadline
    case .rowDetail, .detailFigure: .footnote
    case .axis, .tag: .caption2
    }
  }

  /// Allo's digits differ in width unless asked, and a changing score would shift. The mono's never do.
  public var tabular: Bool { self == .heroScore }
}
