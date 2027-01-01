import Engine
import Foundation
import Synchronization

/// Text by key in a folder: what the engine's caches hold (`EngineHost.files`). A write is seen at once and put on disk on
/// a queue behind it, in the order they came.
public final class FileStore: KeyStore {
  /// Not yet on disk: text to write, or nil for one to remove. Numbered, so a write only clears itself.
  private struct Waiting {
    var id: Int
    var text: String?
  }
  private struct State {
    var waiting: [String: Waiting] = [:]
    var count = 0
  }
  private let folder: Folder
  private let state = Mutex(State())
  private let queue = DispatchQueue(label: "FileStore", qos: .utility)

  public convenience init(_ folder: URL) { self.init(Folder(folder)) }
  package init(_ folder: Folder) { self.folder = folder }

  /// A store for each of the engine's caches, in folders of their own.
  public static func areas(in folder: URL) -> [FileArea: any KeyStore] {
    Dictionary(uniqueKeysWithValues: FileArea.allCases.map { ($0, FileStore(folder.appending(path: $0.rawValue))) })
  }

  public func get(_ key: String) -> String? {
    if let waiting = state.withLock({ $0.waiting[key] }) { return waiting.text }
    return folder.read(key).map { String(decoding: $0.body, as: UTF8.self) }
  }
  public func set(_ key: String, _ value: String) { put(key, value) }
  public func remove(_ key: String) { put(key, nil) }
  public func keys() -> [String] {
    let waiting = state.withLock { $0.waiting }
    return Set(folder.names()).filter { waiting[$0] == nil } + waiting.filter { $0.value.text != nil }.keys
  }

  /// Returns once everything asked for so far is on disk.
  public func finish() { queue.sync {} }

  private func put(_ key: String, _ text: String?) {
    let id = state.withLock {
      $0.count += 1
      $0.waiting[key] = Waiting(id: $0.count, text: text)
      return $0.count
    }
    queue.async { [self] in
      // One written over before its turn is never written.
      guard state.withLock({ $0.waiting[key]?.id == id }) else { return }
      // A full disk leaves what was there: an index from before still names what the other files hold, and any other name
      // stands for its contents.
      if let text {
        do { try folder.write(key, body: Data(text.utf8)) } catch { AppLog.problem("The engine's file wasn't kept", error) }
      } else {
        folder.remove(key)
      }
      state.withLock { if $0.waiting[key]?.id == id { $0.waiting[key] = nil } }
    }
  }
}
