import CoreText
import Foundation
@_exported import DesignCore

/// The fonts in this package, which iOS doesn't know about until it's told. Call `register` before the first view.
public enum DesignFonts {
  public static func register() { _ = missing }

  /// The faces that wouldn't load, which should be none. Asking for one draws the system's font instead, silently.
  public static let missing: [String] = (FontFace.files + FontFace.tasteFiles).filter { name in
    guard let url = Bundle.module.url(forResource: name, withExtension: "ttf") else { return true }
    return !CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
  }
}
