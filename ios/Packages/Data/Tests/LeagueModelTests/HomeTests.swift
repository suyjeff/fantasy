import Client
import Engine
import Foundation
import Slices
import Testing
@testable import LeagueModel

@MainActor @Suite struct Homes {
  /// A home in a folder and defaults of a test's own.
  private func with(_ use: @MainActor (URL, UserDefaults, () -> Home) async throws -> Void) async throws {
    let name = "home-\(UUID().uuidString)"
    let defaults = try #require(UserDefaults(suiteName: name))
    defer { UserDefaults().removePersistentDomain(forName: name) }
    try await withFolder { folder in try await use(folder, defaults) { Home(folder, defaults: defaults, domain: name) } }
  }
  private func files(_ folder: URL) -> [String] {
    (FileManager.default.enumerator(at: folder, includingPropertiesForKeys: [.isRegularFileKey])?.allObjects as? [URL] ?? [])
      .filter { (try? $0.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile) == true }.map(\.lastPathComponent)
  }

  @Test("Starting over leaves nothing, whatever is still being written") func over() async throws {
    try await with { folder, defaults, open in
      let home = open()
      let (store, saved) = (FileStore(home.folder.appending(path: "engine")), SavedSlices(home.folder.appending(path: "slices")))
      let kept = home.kept
      let league = League(engine: StandIn(), saved: saved)
      league.inFront = true
      league.open(LoadArg(username: "u", leagueId: "1"))
      #expect(await soon { league.week?.current == true })
      kept.set("ff:read", "1")
      defaults.set("x", forKey: "opened")
      store.set("a", "1")
      (store.finish(), saved.finish())
      #expect(files(folder).count > 2)

      league.close()
      home.startOver()
      #expect(files(folder).isEmpty && kept.get("ff:read") == nil && defaults.string(forKey: "opened") == nil)
      // What was on its way lands nowhere.
      store.set("b", "2")
      kept.set("ff:read", "2")
      saved.write(try await StandIn().ask(.week, NoArg()), at: Date(), for: .week, of: LoadArg(username: "u"))
      (store.finish(), saved.finish())
      try await Task.sleep(for: .milliseconds(50))
      #expect(files(folder).isEmpty)
      #expect(home.kept.get("ff:read") == nil && home.kept.keys().isEmpty)
      #expect(league.stage == .closed && league.week == nil && league.settings == nil)
      await #expect(throws: CancellationError.self) { try await league.ask(.week) }

      // And it can be lived in again.
      home.kept.set("ff:read", "3")
      FileStore(home.folder).set("c", "3")
      #expect(home.kept.get("ff:read") == "3")
      #expect(await soon { !files(folder).isEmpty })
    }
  }
  @Test("Clearing the files keeps the league and what you said, and the next launch finds the same folder") func clear() async throws {
    try await with { folder, defaults, open in
      let home = open()
      let was = home.folder
      home.kept.set("ff:read", "1")
      defaults.set("x", forKey: "opened")
      let store = FileStore(was)
      store.set("a", "1")
      store.finish()
      #expect(open().folder.lastPathComponent == was.lastPathComponent)
      home.clearFiles()
      #expect(files(folder).isEmpty && home.folder != was)
      #expect(home.kept.get("ff:read") == "1" && defaults.string(forKey: "opened") == "x")
    }
  }
}
