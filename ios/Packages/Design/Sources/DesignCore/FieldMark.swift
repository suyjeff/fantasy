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

  /// How much wider than tall it is drawn. A real one, end zones and all, is 2.25, which leaves the dots on a phone little room.
  public static let shape = 1.85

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

/// The drawn field's colours: chalk is the same in every theme, and each has grass of its own beside its other colours.
public enum Grass {
  /// Its two mowings, by turns every ten yards.
  public static func mown(_ theme: Theme) -> (RGB, RGB) {
    switch theme {
    case .iris, .team: (RGB(0x1F7A55), RGB(0x27825D))
    case .mauve: (RGB(0x44735F), RGB(0x4B7D68))
    case .pink: (RGB(0x1F7A6E), RGB(0x278277))
    // Rosé Pine's own pine, which is a blue.
    case .moon: (RGB(0x286983), RGB(0x31728C))
    case .neon: (RGB(0x0F7520), RGB(0x187E29))
    }
  }
  public static let chalk = RGB(0xE4F3EA)
  /// Round a dot, and what is drawn on it: near black on a pale one and white on a dark one, so that it stands out from the grass
  /// in any side's colour.
  public static func edge(of fill: RGB) -> RGB { fill.luminance > 0.18 ? ink : .white }
  public static let ink = RGB(0x06120D)
  /// The play that is picked.
  public static let picked = RGB(0xFFE36B)
}
