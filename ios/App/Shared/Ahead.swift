import LeagueModel
import Screens
import Slices

extension League {
    /// Asks what a tray opens on as the finger lands on the way to it, so that it has its page in its first frame. `Asked` has
    /// it from the same place, and asks again.
    func ahead(of route: Route) {
        guard stage == .ready else { return }
        let place: [AnyHashable] = [route, 0]
        Task {
            // The tray says what is wrong, if it is opened.
            do {
                switch route {
                case .player(let id): answers.keep(try await ask(.player, PlayerArg(id)), at: place)
                case .team(let id): answers.keep(try await ask(.team, TeamArg(id)), at: place)
                case .matchup(let a, let b, let week): answers.keep(try await ask(.matchup, MatchupArg(a, b, week: week)), at: place)
                case .game(let key): answers.keep(try await ask(.game, GameArg(key)), at: place)
                case .waiver(let id): answers.keep(try await ask(.waiver, PlayerArg(id)), at: place)
                case .startSit(let ids): answers.keep(try await ask(.startSit, StartSitArg(players: ids)), at: place)
                case .trade(let key):
                    if let me = settings?.team?.id, let deal = TradeArg(key: key)?.deal(from: me) { answers.keep(try await ask(.deal, PriceArg(deal)), at: place) }
                default: break
                }
            } catch {}
        }
    }
}
