import Client
import Engine
import Foundation
import Slices

/// A slice, and how old what it says is.
public struct Shown<Slice: Equatable & Sendable>: Equatable, Sendable {
  public var slice: Slice
  public var at: Date
  /// Read again since the league was opened. False for the last visit's, which is marked with its age.
  public var current: Bool

  public init(_ slice: Slice, at: Date, current: Bool) { (self.slice, self.at, self.current) = (slice, at, current) }
}

/// The last slice of each screen that is asked for with nothing, by league: what the app draws before the engine has
/// started, and what widgets draw.
public final class SavedSlices: Sendable {
  private let folder: Folder
  private let queue = DispatchQueue(label: "SavedSlices", qos: .utility)

  public convenience init(_ folder: URL) { self.init(Folder(folder)) }
  package init(_ folder: Folder) { self.folder = folder }

  /// Nil when there is none, or it was written by a version that said something else.
  public func read<Slice>(_ screen: Screen<NoArg, Slice>, of league: LoadArg) -> Shown<Slice>? {
    guard let entry = folder.read(Self.name(screen.name, league)),
      let at = try? JSONDecoder().decode(Timestamp.self, from: entry.head),
      let slice = try? JSONDecoder().decode(Slice.self, from: entry.body)
    else { return nil }
    return Shown(slice, at: at.date, current: false)
  }

  /// On a queue behind this, in the order they came.
  public func write<Slice>(_ slice: Slice, at: Date, for screen: Screen<NoArg, Slice>, of league: LoadArg) {
    queue.async { [folder] in
      guard let head = try? JSONEncoder().encode(Timestamp(at)), let body = try? JSONEncoder().encode(slice) else { return }
      // Failed, the one before stays, with its own age.
      do { try folder.write(Self.name(screen.name, league), head: head, body: body) } catch { AppLog.problem("A screen wasn't kept", error) }
    }
  }
  /// Lets go of what hasn't been said again in this long: each season, forecast and weight of a league has answers of its own.
  static let kept: TimeInterval = 30 * 24 * 3600
  public func tidy(now: Date = Date()) { queue.async { [folder] in folder.prune(before: now.addingTimeInterval(-Self.kept)) } }

  /// Returns once everything given so far is on disk.
  public func finish() { queue.sync {} }

  private static func name(_ screen: ScreenName, _ league: LoadArg) -> String {
    let encoder = JSONEncoder()
    encoder.outputFormatting = .sortedKeys
    let league = (try? encoder.encode(league)).map { String(decoding: $0, as: UTF8.self) } ?? ""
    return "\(screen.rawValue) \(league)"
  }
}
