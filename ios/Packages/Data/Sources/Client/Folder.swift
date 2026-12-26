import Foundation

/// Entries by name in one folder, each a file of its own: a line of what it is, its name, then its bytes. Each is written
/// whole or not at all, and one that doesn't read is one that isn't there.
package struct Folder: Sendable {
  package struct Entry {
    package var head: Data
    package var body: Data
  }
  package let url: URL
  /// Whole or not at all. A test's can fail, as a full disk does.
  package var put: @Sendable (Data, URL) throws -> Void = { try $0.write(to: $1, options: .atomic) }

  package init(_ url: URL) {
    self.url = url
    try? FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
    #if canImport(Darwin)
    // All of it can be read again.
    var left = url
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    try? left.setResourceValues(values)
    #endif
  }

  package func read(_ name: String) -> Entry? {
    guard let data = try? Data(contentsOf: file(name)), let (kept, entry) = Self.split(data), kept == name else { return nil }
    return entry
  }
  package func write(_ name: String, head: Data = Data(), body: Data) throws {
    var out = head
    out.append(0x0A)
    out.append(Data(name.utf8))
    out.append(0x0A)
    out.append(body)
    try put(out, file(name))
  }
  package func remove(_ name: String) { try? FileManager.default.removeItem(at: file(name)) }

  /// Says an entry was of use, for `prune`.
  package func touch(_ name: String) {
    try? FileManager.default.setAttributes([.modificationDate: Date()], ofItemAtPath: file(name).path(percentEncoded: false))
  }
  /// Removes what was last written or touched before `date`.
  package func prune(before date: Date) {
    for file in files() {
      let at = (try? FileManager.default.attributesOfItem(atPath: file.path(percentEncoded: false)))?[.modificationDate] as? Date
      if let at, at < date { try? FileManager.default.removeItem(at: file) }
    }
  }
  /// Reads no more of each file than its name.
  package func names() -> [String] {
    files().compactMap { file in
      guard let handle = try? FileHandle(forReadingFrom: file) else { return nil }
      defer { try? handle.close() }
      return (try? handle.read(upToCount: 4096)).flatMap { Self.split($0)?.name }
    }
  }

  private func files() -> [URL] { (try? FileManager.default.contentsOfDirectory(at: url, includingPropertiesForKeys: nil)) ?? [] }
  private static func split(_ data: Data) -> (name: String, entry: Entry)? {
    guard let first = data.firstIndex(of: 0x0A), let second = data[(first + 1)...].firstIndex(of: 0x0A) else { return nil }
    return (String(decoding: data[(first + 1)..<second], as: UTF8.self), Entry(head: Data(data[..<first]), body: Data(data[(second + 1)...])))
  }
  /// Names are addresses and keys of any length, so files go by a hash of them (64-bit FNV-1a). Two that share one take turns:
  /// the name in the file tells them apart.
  private func file(_ name: String) -> URL {
    var hash: UInt64 = 0xcbf2_9ce4_8422_2325
    for byte in name.utf8 { hash = (hash ^ UInt64(byte)) &* 0x100_0000_01b3 }
    return url.appending(path: String(hash, radix: 16))
  }
}
