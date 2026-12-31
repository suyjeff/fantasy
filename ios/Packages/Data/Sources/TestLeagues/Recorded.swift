#if canImport(JavaScriptCore)
import Client
import Engine
import Foundation
import Golden
import LeagueModel
import Slices

/// The app as it is on a network that is a recording, for a test to set it up from nothing: everything is real but what
/// Sleeper and ESPN answer, and the time, which stands at week 13 of the golden league.
///
/// `manager5` has three leagues, `manager1` one and `newcomer` none; nobody else is on Sleeper. ESPN has one public league,
/// 1234567, and 7654321, which is private.
public enum Recorded {
  public static var now: Date { Timestamp(milliseconds: Recordings.all.leagues["wk13"]!.at).date }

  /// Kept apart from the app's own.
  @MainActor public static func home() -> Home {
    let name = "recorded"
    return Home(URL.applicationSupportDirectory.appending(path: name), defaults: UserDefaults(suiteName: name)!, domain: name)
  }
  @MainActor public static func league(in home: Home) -> League {
    let folder = home.folder
    let client = Client(folder: folder.appending(path: "http"), transport: { reply($0.url) })
    let host = EngineHost(kept: home.kept, files: FileStore.areas(in: folder.appending(path: "engine")), fetch: client.fetch)
    return League(engine: Recordings.engine(in: host), saved: SavedSlices(folder.appending(path: "slices")), looksAhead: true, now: { now })
  }

  // The golden league, two more just like it by other names, and a manager in the first alone.
  private static let (first, second, third, single) = ("100000000000009901", "100000000000009927", "100000000000009955", "100000000000000003")

  public static func reply(_ url: URL) -> FetchReply {
    let address = url.absoluteString
    if url.host()?.hasSuffix("fantasy.espn.com") == true {
      if address.contains("/leagues/7654321") { return FetchReply(status: 401) }
      let replies = Recordings.espn.replies
      return (replies[address] ?? replies[address.removingPercentEncoding ?? address]).map(sent) ?? FetchReply(status: 404)
    }
    func recorded(_ address: String) -> String? {
      let reply = Recordings.reply("wk13", FetchRequest(url: URL(string: address)!))
      return reply.status == 200 ? String(decoding: reply.body, as: UTF8.self) : nil
    }
    /// What was said of the golden league, said of one just like it.
    func copy(_ address: String, _ league: String) -> String? {
      guard let body = recorded(address.replacingOccurrences(of: league, with: first))?.replacingOccurrences(of: first, with: league) else { return nil }
      return address.hasSuffix(league) ? body.replacingOccurrences(of: #""name":"Fixture League""#, with: #""name":"\#(league == second ? "Fixture League 2" : "Office League")""#) : body
    }
    let path = url.path()
    switch path {
    case "/v1/user/manager1": return sent(#"{"user_id":"\#(single)","username":"manager1","display_name":"Manager 1","avatar":null}"#)
    case "/v1/user/newcomer": return sent(#"{"user_id":"1","username":"newcomer","display_name":"Newcomer","avatar":null}"#)
    case "/v1/user/\(single)/leagues/nfl/2026": return sent("[\(recorded("https://api.sleeper.app/v1/league/\(first)") ?? "")]")
    case _ where path.hasSuffix("/leagues/nfl/2026"):
      // Two are in the recording, and the third is after them.
      guard let body = recorded(address), let end = body.lastIndex(of: "]"), let last = copy("https://api.sleeper.app/v1/league/\(third)", third) else { return sent("[]") }
      return sent("\(body[..<end]),\(last)]")
    case _ where path.contains(second): return sent(copy(address, second) ?? "[]")
    case _ where path.contains(third): return sent(copy(address, third) ?? "[]")
    default:
      if let body = recorded(address) { return sent(body) }
      // Weeks the recording lacks, without which a league isn't saved, and seasons somebody sat out.
      return path.hasPrefix("/v1/league/") || path.contains("/leagues/nfl/") ? sent("[]") : FetchReply(status: 404)
    }
  }
  private static func sent(_ body: String) -> FetchReply {
    FetchReply(status: 200, headers: ["content-type": "application/json"], body: Data(body.utf8))
  }
}
#endif
