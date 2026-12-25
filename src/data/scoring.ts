import type { StatLine } from './types'
import { round2 } from '@/shared/lib/num'

/**
 * Sleeper scores a stat line by multiplying each scoring_settings key by the
 * matching stat key. Stat lines already carry the derived flags Sleeper uses
 * (pts_allow_0, bonus_rec_te, fgm_40_49, ...), so a straight dot product is
 * exactly what the app does.
 *
 * Verified against the live API: for every rostered player in both 2026
 * leagues, this reproduces Sleeper's own `players_points` to the cent.
 */
export const scoreStatLine = (
  stats: StatLine | undefined | null,
  scoring: Record<string, number>,
): number => {
  if (!stats) return 0
  const { keys, weights } = weightsOf(scoring)
  let total = 0
  for (let i = 0; i < keys.length; i++) {
    const value = stats[keys[i]]
    if (!value) continue
    total += weights[i] * value
  }
  return round2(total)
}

/** A league's non-zero weights in the settings' own order (same sum, same bits), compiled once per settings object. */
type Compiled = { keys: string[]; weights: number[]; /** Whether it scores a key a projection line may need derived. */ buckets: boolean }
const compiled = new WeakMap<Record<string, number>, Compiled>()
const weightsOf = (scoring: Record<string, number>) => {
  let c = compiled.get(scoring)
  if (!c) {
    c = { keys: [], weights: [], buckets: false }
    for (const key of Object.keys(scoring)) {
      const weight = scoring[key]
      if (!weight) continue
      c.keys.push(key)
      c.weights.push(weight)
      if (key === 'fgm_50_59' || key.startsWith('pts_allow_') || key.startsWith('yds_allow_')) c.buckets = true
    }
    compiled.set(scoring, c)
  }
  return c
}

// Whether a line counts as played is decided with the shared cut of the same week (src/data/sleeperTrim).
export { statLinePlayed } from './sleeperTrim'

// ---------- Projection lines ----------
//
// Sleeper's projection lines carry less detail than its stat lines, and sometimes the older shape of a key. Scored
// with a straight dot product against a league's settings, a few of what the league scores would come out zero though
// the projection does carry them in another form. Measured over every projection line of 2026 weeks 1–8 against both
// leagues' settings:
//
//   fgm_50p          Projections count 50+ yard field goals as one bucket. A league on Sleeper's current kicking
//                    settings (fgm_50_59 and fgm_60p, no fgm_50p) would score them at nothing: Brandon Aubrey,
//                    week 8, 7.61 instead of 9.93. They are scored as fgm_50_59, the only 50+ bucket a projection can
//                    fill (60-yarders are a few percent of 50+ makes, and Sleeper's own projected points pay them as
//                    the 50+ bucket).
//   pts_allow_*,     Defense lines carry the bucket their projected points or yards allowed fall in. A line with only
//   yds_allow_*      the total gets its bucket from it.
//
// Left as Sleeper scores them, on purpose:
//
//   fgmiss           Projections carry missed field goals only as distance buckets (fgmiss_30_39, ...), and
//                    Sleeper's projected points do not count them: its default half-PPR settings score fgmiss at −1,
//                    yet pts_half_ppr on every projected kicker equals his makes alone (to the line's rounding). The
//                    misses stay unscored so a projection here reads what it reads in Sleeper.
//   bonus_*          Yardage and reception bonuses are thresholds on a single game; a projection's means cannot say
//                    whether they are crossed, and Sleeper does not project them.

/** Points-allowed buckets, as Sleeper names them, by their upper bound. */
const PTS_ALLOW: [string, number][] = [
  ['pts_allow_0', 0],
  ['pts_allow_1_6', 6],
  ['pts_allow_7_13', 13],
  ['pts_allow_14_20', 20],
  ['pts_allow_21_27', 27],
  ['pts_allow_28_34', 34],
  ['pts_allow_35p', Infinity],
]
const YDS_ALLOW: [string, number][] = [
  ['yds_allow_0_100', 99],
  ['yds_allow_100_199', 199],
  ['yds_allow_200_299', 299],
  ['yds_allow_300_349', 349],
  ['yds_allow_350_399', 399],
  ['yds_allow_400_449', 449],
  ['yds_allow_450_499', 499],
  ['yds_allow_500_549', 549],
  ['yds_allow_550p', Infinity],
]
const bucket = (table: [string, number][], v: number) => table.find(([, hi]) => Math.round(v) <= hi)![0]

/**
 * A projection line in the shape a league's settings read: the keys the league scores that the line carries in
 * another form, filled from it (see above). Keys the line already has are never touched.
 */
export const deriveProjectionLine = (line: StatLine, scoring: Record<string, number>): StatLine => {
  const out: StatLine = { ...line }
  if (out.fgm_50p != null && out.fgm_50_59 == null && out.fgm_60p == null && !scoring.fgm_50p && scoring.fgm_50_59) out.fgm_50_59 = out.fgm_50p
  if (out.pts_allow != null && !PTS_ALLOW.some(([k]) => out[k] != null)) out[bucket(PTS_ALLOW, out.pts_allow)] = 1
  if (out.yds_allow != null && !YDS_ALLOW.some(([k]) => out[k] != null)) out[bucket(YDS_ALLOW, out.yds_allow)] = 1
  return out
}

/** A Sleeper projection line in a league's scoring: derived to the league's keys, then scored like any stat line. */
export const scoreProjectionLine = (line: StatLine | undefined | null, scoring: Record<string, number>) =>
  line ? scoreStatLine(weightsOf(scoring).buckets ? deriveProjectionLine(line, scoring) : line, scoring) : 0
