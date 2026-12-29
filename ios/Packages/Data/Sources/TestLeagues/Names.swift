#if canImport(JavaScriptCore)
import Engine
import Foundation

/// The worst names a league could really have, in place of the test league's own: long, one letter, emoji, other scripts, and
/// words that don't break.
enum Names {
  private static let teams = [
    "Dense Tables": "The Unbearable Lightness of Being Benched Again",
    "Mono Labels": "A",
    "Quiet Accent": "Šimon’s “Totally Legal” Waiver Wire Emporium & Sons, LLC",
    "Dot Grid": "🏈🔥🏆 CHAMPS 🏆🔥🏈",
    "Terse Copy": "Llanfairpwllgwyngyllgogerychwyrndrobwll",
    "Flat Fills": "東京タッチダウン・サムライズ",
    "Tight Leading": "فريق الأبطال",
    "Square Corners": "Ja’Marr the Merrier, Tua Much Information",
    "Plex Sans": "???",
    "Hairline Rules": "xX_TouchdownMachine_Xx",
    "Thin Strokes": "Nguyễn Thị Phương Thảo’s Fighting Phở",
    "Hard Edges": "team bartholomew.fitzgerald42",
  ]
  private static let managers = [
    "Manager 5": "bartholomewfitzgerald1987", "Manager 1": "jo", "Manager 9": "AleksandraWisniewskaKowalczyk", "Manager 12": "🏈",
  ]
  /// First and last. The second is a real player's whole name.
  private static let players = [
    ("Jayden", "Daniels", "Jaxon-Marquez", "Valdes-Scantling III"), ("Blake", "Corum", "Equanimeous Tristan Imhotep", "St. Brown"),
    ("Christian", "McCaffrey", "Bo", "Ax"),
  ]

  static func put(_ url: URL, _ reply: FetchReply) -> FetchReply {
    let path = url.path()
    var said: [(String, String)] = []
    if path.hasSuffix("/users") || path.hasPrefix("/v1/user/") {
      said = teams.map { ("\"team_name\":\"\($0)\"", "\"team_name\":\"\($1)\"") } + managers.map { ("\"display_name\":\"\($0)\"", "\"display_name\":\"\($1)\"") }
    } else if path.hasSuffix("/players/nfl") {
      said = players.map { ("\"last_name\":\"\($1)\",\"full_name\":\"\($0) \($1)\"", "\"last_name\":\"\($3)\",\"full_name\":\"\($2) \($3)\"") }
    }
    guard !said.isEmpty else { return reply }
    let body = said.reduce(String(decoding: reply.body, as: UTF8.self)) { $0.replacingOccurrences(of: $1.0, with: $1.1) }
    return FetchReply(status: reply.status, headers: reply.headers, body: Data(body.utf8))
  }
}
#endif
