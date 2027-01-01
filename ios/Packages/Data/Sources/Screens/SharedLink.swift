import Foundation
import Slices

/// A link someone shared from the website or the app: a week's ranking or a trade, and the league it is from
/// (workers/grades/src/links.ts writes them, and src/shared/hooks/useDeepLink.ts reads them on the web).
public struct SharedLink: Equatable, Sendable {
  public enum What: Equatable, Sendable {
    /// Nil for the latest.
    case reveal(week: Int?)
    /// The deal, as the link has it.
    case trade(String)
  }
  public var league: LeagueID?
  public var season: String?
  public var what: What

  /// Nil for any address that isn't one: those are the browser's.
  public init?(_ url: URL) {
    guard url.scheme == "https", url.host()?.lowercased() == "ff.sujeff.com", ["", "/"].contains(url.path()),
      let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems
    else { return nil }
    func value(_ name: String) -> String? { items.first { $0.name == name }?.value }
    league = value("league").flatMap { $0.wholeMatch(of: /[A-Za-z0-9:_.\-]{1,64}/) == nil ? nil : LeagueID($0) }
    season = value("season").flatMap { $0.wholeMatch(of: /[0-9]{4}/) == nil ? nil : $0 }
    if let trade = value("trade") {
      // Its teams mean something only in their own league.
      guard league != nil else { return nil }
      what = .trade(trade)
    } else if items.contains(where: { $0.name == "reveal" }) {
      // A bare 1 means the latest, and week 1 is "01".
      let week = value("reveal").flatMap { $0 == "1" || $0.wholeMatch(of: /[0-9]{1,2}/) == nil ? nil : Int($0) }
      what = .reveal(week: week == 0 ? nil : week)
    } else {
      return nil
    }
  }

  public enum Way: Equatable, Sendable {
    /// Its league is the one that is open.
    case here
    /// It is another of yours, opened like this.
    case open(LoadArg)
    /// You aren't in it, or it is from another season.
    case nowhere
  }
  /// `saved` are the leagues in the app, which can be of another manager or on ESPN.
  public func way(from asked: LoadArg, _ settings: SettingsSlice, saved: SavedLeagues) -> Way {
    guard let league else { return .here }
    if league == settings.leagueId {
      guard let season, season != settings.season else { return .here }
      // An ESPN league has one number in every season.
      guard settings.seasons.contains(season) else { return .nowhere }
      var then = asked
      (then.leagueId, then.season) = (asked.leagueId, season == settings.seasons.first ? nil : season)
      return then.place == asked.place ? .nowhere : .open(then)
    }
    // Never the one that is open: it has turned out to be another.
    if let other = saved.all.first(where: { $0.goes(by: league) && $0.arg.place != asked.place }) { return .open(other.arg) }
    return SettingsWords.leagues(asked, settings).first { $0.id == league.rawValue }.map { .open($0.opens) } ?? .nowhere
  }
  public static let elsewhere = "It’s from a league or season you don’t have open here. Switch to that one, then open the link again."
}
