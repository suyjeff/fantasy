import Slices

/// What Search says: the rankings it opens on, and what it finds.
public enum SearchWords {
  // ---------- Found ----------

  /// Somewhere to go: its name, the tab it is on where that is another word, and the way there.
  public struct Place: Equatable, Sendable {
    public var name: String
    public var on: String?
    public var route: Route
  }

  /// The screens found, each place once: the web has pages of its own for what one tab here holds.
  public static func places(_ pages: [SearchSlice.Page]) -> [Place] {
    var seen: Set<Route> = []
    return pages.compactMap { page in
      guard let route = route(page.page), seen.insert(route).inserted else { return nil }
      let on: String? = switch route {
      case .tab(let tab): tab.title
      case .part(let part): part.tab.title
      case .settings: SettingsWords.title
      default: nil
      }
      let name = title(page.label)
      return Place(name: name, on: on == name ? nil : on, route: route)
    }
  }
  /// "Playoff odds" as the app writes a screen's name, "Playoff Odds".
  private static func title(_ name: String) -> String {
    name.split(separator: " ").enumerated().map { $0 > 0 && ["to", "of", "and"].contains($1) ? String($1) : $1.prefix(1).uppercased() + $1.dropFirst() }
      .joined(separator: " ")
  }

  /// Where a page of the web app's is here, from its address ("teams/standings"). Nil for one with no place yet.
  public static func route(_ page: String) -> Route? {
    switch page.prefix(while: { $0 != "/" }) {
    case "dash", "slate": .tab(.week)
    case "me": page == "me/lineup" ? .part(.lineup) : page == "me/roster" || page == "me/news" ? .part(.roster) : .tab(.team)
    case "waivers": .part(.waivers)
    case "startsit": .part(.lineup)
    case "trades": ["trades/targets", "trades/needs"].contains(page) ? .part(.targets) : .tab(.trades)
    case "teams": .part(page == "teams/standings" ? .standings : .power)
    case "playoffs": .part(.playoffs)
    case "players": .tab(.search)
    case "matchup": Route(path: page)
    case "settings": .settings
    default: nil
    }
  }

  // ---------- The rankings ----------

  public static func position(_ pos: String) -> String { pos == "ALL" ? "All Positions" : pos }
  public static func own(_ own: OwnFilter) -> String {
    switch own {
    case .all: "All Players"
    case .available: "Free Agents"
    case .rostered: "On a Team"
    case .mine: "Your Team"
    }
  }
  public static func basis(_ basis: PlayersBasis) -> String { basis == .ahead ? "Weeks Ahead" : "This Season" }
  /// What the two figures on every row are, the one the list is sorted by first.
  public static func key(_ basis: PlayersBasis) -> String { basis == .ahead ? "Points a week over a free agent" : "Wins added" }

  /// "RB1, DET, Square Corners".
  public static func detail(_ row: PlayerRow) -> String { [row.posRank, row.player.nfl, row.standing].compactMap { $0 }.joined(separator: ", ") }
  /// His figure, which the list is sorted by, and the one under it.
  public static func figures(_ row: PlayerRow, _ basis: PlayersBasis) -> (main: Figure, under: Figure) {
    basis == .ahead ? (row.value, row.perWeek) : (row.war, row.ppg)
  }

  /// How long a projection of yours lasts: "Week 13", or "Rest of season".
  public static func lasts(_ read: SettingsSlice.Read) -> String { read.scope == .week ? "Week \(read.week)" : "Rest of season" }
}
