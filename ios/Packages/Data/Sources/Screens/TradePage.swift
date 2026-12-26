import Slices

extension TradeArg {
  /// "12|2449,7553>6770": whom it is with, who goes and who comes, spelled as the engine does (`ideaKey`).
  public var key: String { "\(partner)|\(Self.list(give))>\(Self.list(get))" }
  private static func list(_ players: [PlayerID]) -> String { players.map(\.rawValue).sorted().joined(separator: ",") }

  public init?(key: String) {
    let sides = key.split(separator: "|", omittingEmptySubsequences: false)
    guard sides.count == 2, !sides[0].isEmpty else { return nil }
    let players = sides[1].split(separator: ">", omittingEmptySubsequences: false).map { $0.split(separator: ",").map { PlayerID(String($0)) } }
    guard players.count == 2, players.allSatisfy({ !$0.isEmpty }) else { return nil }
    self.init(partner: TeamID(String(sides[0])), give: players[0], get: players[1])
  }

  /// The same as a deal of two teams, yours first.
  public func deal(from me: TeamID) -> DealArg {
    DealArg(teams: [me, partner], moves: give.map { .init($0, from: me, to: partner) } + get.map { .init($0, from: partner, to: me) })
  }
  /// Back from a deal. Nil with a third team, money, or nobody on one of its sides.
  public init?(_ deal: DealArg, from me: TeamID) {
    guard deal.teams.count == 2, deal.faab.isEmpty, let partner = deal.teams.first(where: { $0 != me }) else { return nil }
    let (give, get) = (deal.moves.filter { $0.from == me }.map(\.player), deal.moves.filter { $0.to == me }.map(\.player))
    guard !give.isEmpty, !get.isEmpty else { return nil }
    self.init(partner: partner, give: give, get: get)
  }
}

/// What the Trades tab and a trade's tray say. Every figure comes from the slice as it is written there.
public enum TradeWords {
  public static func sort(_ sort: TradeSort) -> String {
    switch sort {
    case .mine: "Best for you"
    case .likely: "Likeliest"
    case .balanced: "Balanced"
    }
  }
  /// "The deadline was week 13."
  public static func closed(_ deadline: Int?) -> String { deadline.map { "The deadline was week \($0)." } ?? "Not until next season." }

  /// Another way to pay for the same players: "Or send Smith".
  public static func instead(_ card: TradeCard) -> String { "Or send \(names(card.give.map(\.player)))" }
  /// "Smith", "Smith and Pitts", "Smith, Pitts and Diggs".
  public static func names(_ players: [PlayerRef]) -> String {
    list(players.map(\.short))
  }
  public static func list(_ names: [String]) -> String {
    names.count > 1 ? names.dropLast().joined(separator: ", ") + " and " + names.last! : names.first ?? ""
  }
  /// The trade in a sentence, for VoiceOver.
  public static func spoken(_ card: TradeCard) -> [String?] {
    [
      "Send \(card.give.map(\.player.name).joined(separator: ", "))", "get \(card.get.map(\.player.name).joined(separator: ", "))",
      card.partner.name, "\(card.gain.text) points a week", card.better, card.odds.label,
    ]
  }

  /// Your grade: whether they would say yes, as the web words it.
  public static func grade(_ grade: Grade) -> String {
    switch grade {
    case .yes: "Likely"
    case .maybe: "Maybe"
    case .no: "No Way"
    }
  }
  /// The builder's bar, for VoiceOver.
  public static func verdict(_ slice: DealSlice) -> [String] {
    guard slice.active else { return [slice.deal.teams.count > 1 ? "Pick players from either side" : "Pick a team to trade with"] }
    let parts: [String?] = [
      slice.net.isNone ? nil : "\(slice.net.text) points a week for you", slice.unpriced ? "No weeks left to price" : slice.word, slice.odds?.label,
      slice.yours.map { "\($0.text) with your reads" },
    ]
    return parts.compactMap { $0 }.filter { !$0.isEmpty }
  }
  /// "You ⇄ Tight Leading · 3 for 1 · +2.0/wk" as it is said.
  public static func spoken(summary: String) -> String {
    [(" ⇄ ", " and "), (" · ", ", "), ("+", "plus "), ("−", "minus "), ("/wk", " a week")].reduce(summary) { $0.replacing($1.0, with: $1.1) }
  }

  // ---------- Targets ----------

  /// The targets at a position; a flex slot's are in it by where they play.
  public static func targets(_ rows: [TargetRow], at pos: String) -> [TargetRow] { pos == "ALL" ? rows : rows.filter { $0.player.pos == pos } }
  /// The positions any of them play.
  public static func positions(_ slice: TargetsSlice) -> [String] { ["ALL"] + slice.positions.filter { pos in slice.rows.contains { $0.player.pos == pos } } }
  /// "Needs RB +5.2, WR +4.5".
  public static func needs(_ row: NeedRow) -> String {
    let holes = row.holes.filter(\.big)
    return holes.isEmpty ? "No big needs" : "Needs " + holes.map { "\($0.pos) \($0.pts.text)" }.joined(separator: ", ")
  }
  /// "Strong at TE, could send Bowers".
  public static func offers(_ row: NeedRow) -> String? {
    let parts = [row.strong.map { "strong at \($0)" }, row.supply.map { "could send \($0.short)" }].compactMap { $0 }.joined(separator: ", ")
    return parts.isEmpty ? nil : parts.prefix(1).uppercased() + parts.dropFirst()
  }
}
