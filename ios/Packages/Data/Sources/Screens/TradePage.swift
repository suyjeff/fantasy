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
    case .mine: "Best for You"
    case .likely: "Most Likely"
    case .balanced: "Most Even"
    }
  }
  /// "It was week 13. You can trade again next season."
  public static func closed(_ deadline: Int?) -> String { (deadline.map { "It was week \($0). " } ?? "") + "You can trade again next season." }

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
    guard slice.active else { return [start(slice)] }
    let parts: [String?] = [
      slice.net.isNone ? nil : "\(slice.net.text) points a week for you", slice.unpriced ? "No games left this season" : slice.word, slice.odds?.label,
      slice.yours.map { "\($0.text) with your projections" },
    ]
    return parts.compactMap { $0 }.filter { !$0.isEmpty }
  }
  /// What to do first, while there is nothing to price.
  public static func start(_ slice: DealSlice) -> String { slice.deal.teams.count > 1 ? "Choose players from either team" : "Choose a team to trade with" }

  /// The verdict on a trade: "Better for you in 3 of 5 weeks", "Worse for you".
  public static func outcome(_ slice: DealSlice) -> String {
    if slice.unpriced { return "No games left this season" }
    guard !slice.word.isEmpty, let better = slice.sides.first(where: \.team.mine)?.better else { return slice.word }
    // The weeks it is better in would argue with any other verdict.
    return better.hasPrefix("better") && slice.word.hasPrefix("Better") ? slice.word + better.dropFirst(6) : slice.word
  }
  /// What a trade does for every team in it, in the order of its sides. The playoffs only with two.
  public static func changes(_ slice: DealSlice) -> [CompareWords.Row] {
    // Its figures are yours first, as its sides are.
    let odds = slice.sides.count == 2 ? slice.leverage : nil
    return [("Pts/wk", slice.sides.map(\.net)), ("Playoff odds", odds.map { [$0.mine, $0.theirs] } ?? []), ("Title odds", odds.map { [$0.mineTitle, $0.theirsTitle] } ?? []), ("Expert value", slice.sides.map(\.value))].compactMap { title, figures in
      figures.contains { !$0.isNone } ? .init(title: title, figures: figures.map(\.text), best: gainer(figures)) : nil
    }
  }
  /// Whoever gains the most. Nobody does where all lose, or two gain the same.
  private static func gainer(_ figures: [Figure]) -> Int? {
    let values = figures.map { $0.n ?? 0 }
    guard let most = values.max(), most > 0, values.count(where: { $0 == most }) == 1 else { return nil }
    return values.firstIndex(of: most)
  }
  /// A trade in words, to send with its link: whom it is for, your note, what each team gets, and what comes of it.
  public static func message(_ slice: ShareTradeSlice) -> String {
    let sides = slice.sides.map { side in
      let gets = side.players.map(\.player.name) + (side.faab > 0 ? ["$\(side.faab) FAAB"] : [])
      return "\(side.head) \(gets.isEmpty ? "nothing" : list(gets))"
    }
    let stats = slice.stats.map { "\($0.label) \(figure($0))" }
    return ([slice.title, slice.note.map { "“\($0)”" }].compactMap { $0 } + sides + stats).joined(separator: "\n")
  }
  /// "+1.6%", "7.8 to 10.1 pts".
  public static func figure(_ stat: ShareTradeSlice.Stat) -> String {
    guard let unit = stat.unit else { return stat.value }
    return stat.value + (unit == "%" ? "" : " ") + unit
  }

  // ---------- Targets ----------

  /// The targets at a position; a flex slot's are in it by where they play.
  public static func targets(_ rows: [TargetRow], at pos: String) -> [TargetRow] { pos == "ALL" ? rows : rows.filter { $0.player.pos == pos } }
  /// The positions any of them play.
  public static func positions(_ slice: TargetsSlice) -> [String] { ["ALL"] + slice.positions.filter { pos in slice.rows.contains { $0.player.pos == pos } } }
  /// "Needs RB 5.2, WR 4.5".
  public static func needs(_ row: NeedRow) -> String {
    let holes = row.holes.filter(\.big)
    return holes.isEmpty ? "No big needs" : "Needs " + holes.map { "\($0.pos) \(short($0.pts).dropFirst())" }.joined(separator: ", ")
  }
  /// How far a position is under the league's average: "−5.2".
  public static func short(_ points: Figure) -> String { "−" + points.text.drop { $0 == "+" } }
  /// Whom of yours they could use, and what they have plenty of: "Offer them Bowers, strong at QB".
  public static func offers(_ row: NeedRow) -> String? {
    let parts = [row.supply.map { "offer them \($0.short)" }, row.strong.map { "strong at \($0)" }].compactMap { $0 }.joined(separator: ", ")
    return parts.isEmpty ? nil : parts.prefix(1).uppercased() + parts.dropFirst()
  }
}

/// Trades side by side.
public enum CompareWords {
  /// As many as fit across, and as many as the engine takes.
  public static let most = 4

  /// One measure, and what each says of it. `best` is the one that leads, if only one does.
  public struct Row: Equatable, Sendable {
    public var title: String
    public var figures: [String]
    public var best: Int?
  }
  /// The measures any of them has. The least bad of several losses leads nothing. How likely each is to be accepted is a word, and drawn apart.
  public static func rows(_ slice: CompareSlice) -> [Row] {
    func row(_ title: String, _ lead: CompareSlice.Column.Lead, _ text: (CompareSlice.Column) -> String) -> Row? {
      let (figures, leads) = (slice.columns.map(text), slice.columns.indices.filter { slice.columns[$0].best.contains(lead) })
      return figures.contains { $0 != "–" } ? Row(title: title, figures: figures, best: leads.count == 1 && !figures[leads[0]].hasPrefix("−") ? leads[0] : nil) : nil
    }
    let reads = slice.columns.contains { $0.yours != nil }
    return [
      row("Pts/wk", .lineup) { $0.lineup.text },
      // Short enough to stand between two figures.
      reads ? row("Your projections", .yours) { ($0.yours ?? $0.lineup).text } : nil,
      row("Playoff odds", .playoffs) { $0.playoffs.text },
      // "4 of 7", which a third trade leaves no room for.
      row("Better weeks", .weeks) { slice.columns.count > 2 ? $0.weeks.replacing(" of ", with: "/") : $0.weeks },
      row("Expert value", .consensus) { $0.experts.text },
    ].compactMap { $0 }
  }
  /// Which is best at what. One sentence by itself ends as every other banner does, without a full stop, and one about points
  /// has them for its figure: "Trade A adds the most", "+2.0".
  public static func verdict(_ slice: CompareSlice) -> (text: String, perWeek: String?) {
    let text = slice.verdict.hasPrefix("There are no weeks left to project") ? "No games left this season." : slice.verdict
    guard text.hasSuffix("."), !text.dropLast().contains(". ") else { return (text, nil) }
    if let points = text.wholeMatch(of: /(.+), ([0-9.]+) points a week\./) { return (String(points.output.1), "+\(points.output.2)") }
    // With more to say of the same trade, the points go to the figure all the same.
    if let points = text.wholeMatch(of: /(.+ adds? the most), ([0-9.]+) points a week, (and (?:is|are) .+)\./) { return ("\(points.output.1) \(points.output.3)", "+\(points.output.2)") }
    return (String(text.dropLast()), nil)
  }
  /// "Compare 2 Trades".
  public static func open(_ count: Int) -> String { count == 1 ? "Compare 1 Trade" : "Compare \(count) Trades" }
}
