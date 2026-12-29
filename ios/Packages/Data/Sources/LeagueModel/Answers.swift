/// What screens were last told of the league that is open. One opened again is drawn from here in its first frame, while it
/// asks whether that still stands; a tab never opened yet has what it said on the last visit, or what was asked for ahead.
@MainActor
public final class Answers {
  private struct Key: Hashable {
    var place: [AnyHashable]
    var kind: ObjectIdentifier
  }
  /// Trays are opened by the dozen, and a slice is a few kilobytes.
  static let most = 100

  private var said: [Key: any Sendable] = [:]
  /// Oldest first.
  private var order: [Key] = []
  /// Of the screens that are asked with nothing, which are one of a kind.
  private var early: [ObjectIdentifier: any Sendable] = [:]

  init() {}

  public func last<Slice: Sendable>(at place: [AnyHashable], as kind: Slice.Type = Slice.self) -> Slice? {
    (said[Key(place: place, kind: ObjectIdentifier(kind))] ?? early[ObjectIdentifier(kind)]) as? Slice
  }

  /// Nil for a place that has nothing to show any more.
  public func keep<Slice: Sendable>(_ slice: Slice?, at place: [AnyHashable]) {
    let key = Key(place: place, kind: ObjectIdentifier(Slice.self))
    if said[key] != nil { order.removeAll { $0 == key } }
    said[key] = slice
    // Whatever was known before it was asked is older than this.
    early[key.kind] = nil
    guard slice != nil else { return }
    order.append(key)
    if order.count > Self.most { said[order.removeFirst()] = nil }
  }

  /// What a screen would say, before it has been opened. `old` is the last visit's, which nothing newer gives way to.
  func expect<Slice: Sendable>(_ slice: Slice, old: Bool = false) {
    let kind = ObjectIdentifier(Slice.self)
    if old, early[kind] != nil || order.contains(where: { $0.kind == kind }) { return }
    early[kind] = slice
  }

  func forget() { (said, order, early) = ([:], [], [:]) }
}
