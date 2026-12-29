/// Which part of a league is being read, as src/data/loadLeague.ts says it, in its order.
public enum LoadStep: String, CaseIterable, Sendable {
  case you, league, matchups, stats, ahead, health, history
}
