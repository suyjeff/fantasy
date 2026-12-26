#if canImport(JavaScriptCore)
import Golden
@testable import Engine

extension Recordings {
  /// An engine on a league's day, its clock at `clock`, with the league's replies for a network unless given another.
  static func engine(
    _ name: String, kept: any KeyStore = MemoryStore(), fetch: EngineHost.Fetch? = nil,
    report: @escaping @Sendable (ScriptError) -> Void = { _ in }
  ) -> JSEngine {
    JSEngine(EngineHost(kept: kept, fetch: fetch ?? { reply(name, $0) }, report: report), before: clock(all.leagues[name]!.at))
  }
}
#endif
