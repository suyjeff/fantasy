/// A play on a drawn football field: where it ended, which is its dot, and where it began. Places are shares of the field, from its
/// top left.
public struct FieldMark: Identifiable, Hashable, Sendable {
  public struct Place: Hashable, Sendable {
    public let x: Double
    public let y: Double

    public init(_ x: Double, _ y: Double) { (self.x, self.y) = (x, y) }
  }

  public let id: String
  /// Yours, in your side's colour; any other is in the other team's.
  public let isMine: Bool
  /// What kind of play it was. A score has it on its dot, which is larger for it; a long gain only once it is picked.
  public let icon: Icon
  public let isScore: Bool
  public let from: Place
  public let to: Place

  public init(_ id: String, isMine: Bool, isScore: Bool, icon: Icon, from: Place, to: Place) {
    (self.id, self.isMine, self.isScore, self.icon, self.from, self.to) = (id, isMine, isScore, icon, from, to)
  }

  /// A football field with its end zones is 120 yards by 53⅓.
  public static let shape = 120 / (160.0 / 3)

  /// The mark a finger is on: the nearest dot, however far. Field goals land on each other, so a tap on the one that is picked goes
  /// to the next one under it.
  public static func nearest(_ marks: [FieldMark], to point: Place, picked: String?, isTap: Bool) -> FieldMark? {
    func far(_ a: Place, _ b: Place) -> Double {
      let (x, y) = ((a.x - b.x) * shape, a.y - b.y)
      return (x * x + y * y).squareRoot()
    }
    guard let nearest = marks.min(by: { far($0.to, point) < far($1.to, point) }) else { return nil }
    guard isTap else { return nearest }
    let pile = marks.filter { far($0.to, nearest.to) < 0.09 }
    guard let at = pile.firstIndex(where: { $0.id == picked }) else { return nearest }
    return pile[(at + 1) % pile.count]
  }
}

/// The drawn field's colours, grass and chalk in every theme.
public enum Grass {
  /// Its two mowings, by turns every ten yards.
  public static let mown: (RGB, RGB) = (RGB(0x3A7058), RGB(0x417B61))
  public static let chalk = RGB(0xD5EADF)
  /// Round a dot, and what is drawn on it: near black on a pale one and white on a dark one, so that it stands out from the grass
  /// in any side's colour.
  public static func edge(of fill: RGB) -> RGB { fill.luminance > 0.18 ? RGB(0x06120D) : .white }
  /// The play that is picked.
  public static let picked = RGB(0xFFE36B)
}
