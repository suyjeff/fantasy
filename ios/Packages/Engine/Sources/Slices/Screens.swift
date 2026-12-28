/// The engine's screens, by its own names for them (src/native/index.ts, `SCREENS`).
public enum ScreenName: String, Codable, Sendable, CaseIterable {
  case week, pastWeek, matchup, game, plays, widget, lineup, startSit, waivers, freeAgents, streamers, waiver
  case roster, tradeIdeas, targets, deal, editDeal, dealRoster, compare, openTrade, shareTrade, power, standings, race
  case whatIf, playSeason, paths, bracket, roundRecap, reveal, team, players, search, player, settings, method
}

/// A screen: what it is asked with, and what it answers. A slice is optional where there can be nothing to show: no team of
/// yours in the league, or an id that isn't there any more.
public struct Screen<Arg: Codable & Equatable & Sendable, Slice: Codable & Equatable & Sendable>: Sendable {
  public let name: ScreenName
}

extension Screen<NoArg, WeekSlice> { public static var week: Self { Self(name: .week) } }
extension Screen<PastWeekArg, PastWeekSlice?> { public static var pastWeek: Self { Self(name: .pastWeek) } }
extension Screen<MatchupArg, MatchupSlice?> { public static var matchup: Self { Self(name: .matchup) } }
extension Screen<GameArg, GameSlice?> { public static var game: Self { Self(name: .game) } }
extension Screen<NoArg, PlaysSlice> { public static var plays: Self { Self(name: .plays) } }
extension Screen<NoArg, WidgetSlice> { public static var widget: Self { Self(name: .widget) } }
extension Screen<NoArg, LineupSlice?> { public static var lineup: Self { Self(name: .lineup) } }
extension Screen<StartSitArg, StartSitSlice> { public static var startSit: Self { Self(name: .startSit) } }
extension Screen<NoArg, WaiversSlice> { public static var waivers: Self { Self(name: .waivers) } }
extension Screen<FreeAgentsArg, FreeAgentsSlice> { public static var freeAgents: Self { Self(name: .freeAgents) } }
extension Screen<StreamersArg, StreamersSlice> { public static var streamers: Self { Self(name: .streamers) } }
extension Screen<PlayerArg, WaiverSlice?> { public static var waiver: Self { Self(name: .waiver) } }
extension Screen<NoArg, RosterSlice?> { public static var roster: Self { Self(name: .roster) } }
extension Screen<TradeIdeasArg, TradeIdeasSlice> { public static var tradeIdeas: Self { Self(name: .tradeIdeas) } }
extension Screen<TargetsArg, TargetsSlice> { public static var targets: Self { Self(name: .targets) } }
extension Screen<PriceArg, DealSlice> { public static var deal: Self { Self(name: .deal) } }
extension Screen<EditDealArg, DealSlice> { public static var editDeal: Self { Self(name: .editDeal) } }
extension Screen<DealRosterArg, DealRosterSlice> { public static var dealRoster: Self { Self(name: .dealRoster) } }
extension Screen<DealsArg, CompareSlice> { public static var compare: Self { Self(name: .compare) } }
extension Screen<OpenTradeArg, OpenTradeSlice> { public static var openTrade: Self { Self(name: .openTrade) } }
extension Screen<ShareTradeArg, ShareTradeSlice?> { public static var shareTrade: Self { Self(name: .shareTrade) } }
extension Screen<NoArg, PowerSlice> { public static var power: Self { Self(name: .power) } }
extension Screen<NoArg, StandingsSlice> { public static var standings: Self { Self(name: .standings) } }
extension Screen<NoArg, RaceSlice> { public static var race: Self { Self(name: .race) } }
extension Screen<WhatIfArg, WhatIfSlice?> { public static var whatIf: Self { Self(name: .whatIf) } }
extension Screen<PlaySeasonArg, PlayedSeasonSlice?> { public static var playSeason: Self { Self(name: .playSeason) } }
extension Screen<NoArg, MethodSlice> { public static var method: Self { Self(name: .method) } }
extension Screen<PathsArg, PathsSlice?> { public static var paths: Self { Self(name: .paths) } }
extension Screen<NoArg, BracketSlice> { public static var bracket: Self { Self(name: .bracket) } }
extension Screen<RoundRecapArg, RoundRecapSlice?> { public static var roundRecap: Self { Self(name: .roundRecap) } }
extension Screen<RevealArg, RevealSlice> { public static var reveal: Self { Self(name: .reveal) } }
extension Screen<TeamArg, TeamSlice> { public static var team: Self { Self(name: .team) } }
extension Screen<PlayersArg, PlayersSlice> { public static var players: Self { Self(name: .players) } }
extension Screen<SearchArg, SearchSlice> { public static var search: Self { Self(name: .search) } }
extension Screen<PlayerArg, PlayerSlice?> { public static var player: Self { Self(name: .player) } }
extension Screen<NoArg, SettingsSlice> { public static var settings: Self { Self(name: .settings) } }
