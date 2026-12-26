import Foundation

/// ios/Fixtures: what every screen says for every golden league, written by the web repo's tests. Read where it lies: the
/// simulator sees the Mac's files, but a phone wouldn't.
public enum Golden {
  static let folder = URL(filePath: #filePath).deletingLastPathComponent()
    .appending(path: "../../../../Fixtures", directoryHint: .isDirectory).standardizedFileURL

  public struct Case: Sendable {
    public let arg: JSON
    public let out: JSON
  }

  static func names(in folder: URL) throws -> [String] {
    try FileManager.default.contentsOfDirectory(atPath: folder.path(percentEncoded: false)).filter { !$0.hasPrefix(".") }.sorted()
  }
  public static func leagues() throws -> [String] { try names(in: folder) }
  public static func screens(_ league: String) throws -> [String] {
    try names(in: folder.appending(path: league)).map { $0.replacing(".json", with: "") }
  }
  public static func cases(_ league: String, _ screen: String) throws -> [Case] {
    let file = try JSON(Data(contentsOf: folder.appending(path: "\(league)/\(screen).json")))
    return file.items.map { Case(arg: $0["arg"], out: $0["out"]) }
  }
}
