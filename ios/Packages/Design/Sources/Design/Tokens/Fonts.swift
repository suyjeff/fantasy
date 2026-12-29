import CoreText
import Foundation
@_exported import DesignCore

/// The fonts in this package, which iOS doesn't know about until it's told. Call `register` before the first view.
public enum DesignFonts {
  public static func register() { _ = (missing, hasFigures) }

  /// The faces that wouldn't load, which should be none. Asking for one draws the system's font instead, silently.
  public static let missing: [String] = FontFace.files.filter { !load($0) }

  /// MonoLisa is here. A build without it sets its figures in Allo.
  public static let hasFigures: Bool = FontFace.bought.allSatisfy(load)

  private static func load(_ name: String) -> Bool {
    guard let url = Bundle.module.url(forResource: name, withExtension: "ttf") else { return false }
    return CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
  }
}
