// Checks of the projection scoring against Sleeper's own numbers, for the scoring tests and the live run (tests/accuracy).
import { deriveProjectionLine } from '@/data/scoring'
import type { StatLine } from '@/data/types'

/** A bucketed key's family and range: "fgm_50p" → fgm, 50 to ∞; "fgm_50_59" → fgm, 50 to 59. Null if not bucketed. */
const rangeOf = (k: string): { family: string; lo: number; hi: number } | null => {
  const m = /^(.*)_(\d+)(?:_(\d+)|p)$/.exec(k)
  return m ? { family: m[1], lo: Number(m[2]), hi: m[3] != null ? Number(m[3]) : Infinity } : null
}

/**
 * League-scored keys a projection line carries in another form that the derivation did not fill: should be empty for
 * every line. Two ways a key goes missing are checked. A bucket the line carries but the league does not score
 * (fgm_50p) overlapping one the league does (fgm_50_59, fgm_60p) that the derived line still lacks; and a total
 * (pts_allow, yds_allow) whose buckets the league scores with none of them on the line. Keys left unscored on
 * purpose, as Sleeper leaves them (fgmiss from its buckets, bonuses: see src/data/scoring), are not listed.
 */
export const unscoredProjectionKeys = (line: StatLine, scoring: Record<string, number>): string[] => {
  const d = deriveProjectionLine(line, scoring)
  const out: string[] = []
  const scoredKeys = Object.keys(scoring).filter((k) => scoring[k])
  for (const k of Object.keys(line)) {
    if (!line[k] || scoring[k]) continue
    const r = rangeOf(k)
    if (!r) continue
    // The league's buckets this one overlaps: it is covered if any of them was filled.
    const overlapping = scoredKeys.filter((j) => {
      const q = rangeOf(j)
      return !!q && q.family === r.family && q.lo <= r.hi && r.lo <= q.hi
    })
    if (overlapping.length && !overlapping.some((j) => d[j] != null)) out.push(k)
  }
  for (const total of ['pts_allow', 'yds_allow']) {
    const isBucket = (k: string) => k.startsWith(`${total}_`)
    if (d[total] != null && scoredKeys.some(isBucket) && !Object.keys(d).some(isBucket)) out.push(total)
  }
  return out
}

/** Sleeper's default half-PPR settings, as its projected pts_half_ppr reads them (checked line by line, weeks 1–8). */
export const SLEEPER_HALF_PPR: Record<string, number> = {
  pass_yd: 0.04, pass_td: 4, pass_int: -1, pass_2pt: 2,
  rush_yd: 0.1, rush_td: 6, rush_2pt: 2,
  rec: 0.5, rec_yd: 0.1, rec_td: 6, rec_2pt: 2,
  fum_lost: -2,
  fgm_0_19: 3, fgm_20_29: 3, fgm_30_39: 3, fgm_40_49: 4, fgm_50p: 5, xpm: 1, xpmiss: -1, fgmiss: -1,
  sack: 1, int: 2, fum_rec: 2, def_td: 6, st_td: 6, safe: 2, blk_kick: 2, ff: 1,
  pts_allow_0: 10, pts_allow_1_6: 7, pts_allow_7_13: 4, pts_allow_14_20: 1, pts_allow_21_27: 0, pts_allow_28_34: -1, pts_allow_35p: -4,
}

/**
 * How far a score of a published line can sit from Sleeper's own: each stat is rounded to 0.01 in the line, and both
 * totals are rounded to the cent, Sleeper's pts_* and ours (scoreStatLine), half a cent each.
 */
export const roundingTolerance = (line: StatLine, scoring: Record<string, number>) =>
  0.01 + Object.keys(line).reduce((a, k) => a + Math.abs(scoring[k] ?? 0) * 0.005, 0)
