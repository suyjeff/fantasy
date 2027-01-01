import Client
import Engine
import Foundation
import Synchronization

/// Everything the app keeps on the phone: files, which can all be read again, and its part of `UserDefaults`, which holds
/// the league it opens on and what you have said. Nothing is in the Keychain yet; what goes there has to go in `startOver`.
///
/// Clearing takes effect at once, though a league may still be writing: its files' folder is gone, so what it writes late
/// has nowhere to land, and its key store has been shut.
@MainActor public final class Home {
  /// Where the files are, until they are cleared.
  public private(set) var folder: URL
  /// What the engine keeps by key, until it is cleared.
  public var kept: any KeyStore { store }
  public let defaults: UserDefaults

  private let root: URL
  private let domain: String
  private var store: Shuttable

  /// `domain` is what `defaults` are kept under: the app's own is its bundle identifier.
  public init(_ root: URL, defaults: UserDefaults, domain: String) {
    self.root = root
    self.defaults = defaults
    self.domain = domain
    store = Shuttable(DefaultsStore(defaults))
    let had = (try? FileManager.default.contentsOfDirectory(at: root, includingPropertiesForKeys: nil)) ?? []
    folder = had.min { $0.lastPathComponent < $1.lastPathComponent } ?? Self.fresh(in: root)
  }

  /// Lets go of every file. The league that is open has to be closed first, and opened again after.
  public func clearFiles() {
    do { try FileManager.default.removeItem(at: root) } catch CocoaError.fileNoSuchFile { /* Nothing was kept yet. */ } catch { AppLog.problem("The league's files weren't erased", error) }
    folder = Self.fresh(in: root)
  }
  /// As it was before the app was first opened.
  public func startOver() {
    store.shut()
    clearFiles()
    defaults.removePersistentDomain(forName: domain)
    store = Shuttable(DefaultsStore(defaults))
  }

  private static func fresh(in root: URL) -> URL { root.appending(path: UUID().uuidString) }
}

/// A key store that can be taken away from whoever holds it.
private final class Shuttable: KeyStore {
  private let inner: DefaultsStore
  private let isShut = Mutex(false)

  init(_ inner: DefaultsStore) { self.inner = inner }
  func shut() { isShut.withLock { $0 = true } }

  func get(_ key: String) -> String? { isShut.withLock { $0 ? nil : inner.get(key) } }
  func set(_ key: String, _ value: String) { isShut.withLock { if !$0 { inner.set(key, value) } } }
  func remove(_ key: String) { isShut.withLock { if !$0 { inner.remove(key) } } }
  func keys() -> [String] { isShut.withLock { $0 ? [] : inner.keys() } }
}
