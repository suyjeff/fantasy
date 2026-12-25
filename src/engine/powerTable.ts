// Every team in order, each way the Teams page ranks them, and the parts the power score is made of.

import type { Analysis } from './analysis'
import type { Models } from './models'
import type { PowerWeights } from './power'
import { seedOrder } from './forecast'

/** The power score's parts, each with the chart colour it is drawn in. */
export const COMPONENTS: { key: keyof PowerWeights; label: string; slot: string }[] = [
  { key: 'allPlay', label: 'All-play', slot: 's1' },
  { key: 'points', label: 'Scoring', slot: 's2' },
  { key: 'recent', label: 'Recent form', slot: 's3' },
  { key: 'roster', label: 'Roster', slot: 's4' },
  { key: 'efficiency', label: 'Efficiency', slot: 's5' },
]

/** Best projected rating first. */
export const forecastRank = (forecast: Models['forecast']) => (forecast ? [...forecast.ratings].sort((a, b) => b.rating - a.rating).map((r) => r.rosterId) : [])

/** Best Elo first. */
export const eloRank = ({ teams }: Analysis, models: Models) => [...teams].sort((a, b) => (models.eloRated[b.rosterId] ?? 0) - (models.eloRated[a.rosterId] ?? 0)).map((t) => t.rosterId)

/** Rating bars grow from the league average, so a gap shows at its real size rather than stretched end to end. */
export const ratingScale = (forecast: Models['forecast']) => {
  const avg = forecast ? forecast.ratings.reduce((a, r) => a + r.rating, 0) / (forecast.ratings.length || 1) : 0
  return { avg, reach: forecast ? Math.max(15, ...forecast.ratings.map((r) => Math.abs(r.rating - avg))) : 1 }
}

/** The playoff order: by record, except that a league with divisions seeds each division's winner first. */
export const standingsOrder = ({ teams, seasonById }: Analysis, models: Models) => {
  const divisions = models.forecastInput.divisions
  return seedOrder(
    teams,
    (t) => seasonById[t.rosterId].wins + seasonById[t.rosterId].ties / 2,
    (t) => seasonById[t.rosterId].pf,
    divisions ? (t) => divisions[t.rosterId] : undefined,
  )
}

/** Hardest schedule left first. */
export const scheduleOrder = ({ teams, powerById }: Analysis) => [...teams].sort((a, b) => (powerById[b.rosterId].sos ?? 0) - (powerById[a.rosterId].sos ?? 0))
