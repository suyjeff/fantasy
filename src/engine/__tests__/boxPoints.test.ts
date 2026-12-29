import { describe, expect, it } from 'vitest'
import { scoreStatLine } from '@/data/scoring'
import { weekActuals } from '@/data/sleeper'
import type { StatLine } from '@/data/types'
import { boxPoints } from '../weekNow'

const scoring = { pass_yd: 0.04, pass_td: 4, pass_int: -1, rush_yd: 0.1, rush_td: 6, rec: 0.5, rec_yd: 0.1, rec_td: 6, bonus_rec_te: 0.5, rec_2pt: 2, fum_lost: -2, fum_rec_td: 6, st_td: 6, fgm_30_39: 3, fgmiss: -1, xpm: 1, sack: 1, int: 2, def_td: 6, pts_allow_7_13: 4 }
const of = (line: StatLine, pos: string) => boxPoints(line, pos, scoring).map((p) => [p.label, p.pts])

describe('what each part of a box score was worth', () => {
  it('is scored by the league', () => {
    expect(of({ rush_att: 18, rush_yd: 99, rush_td: 1, rec: 5, rec_tgt: 6, rec_yd: 36 }, 'RB')).toEqual([['Rushing', 15.9], ['Receiving', 6.1]])
    expect(of({ rec: 4, rec_tgt: 5, rec_yd: 50, bonus_rec_te: 4, rec_2pt: 1, fum_lost: 1 }, 'TE')).toEqual([['Receiving', 11], ['Fumbles', -2]])
    expect(of({ fga: 2, fgm: 1, fgm_30_39: 1, fgmiss: 1, xpa: 2, xpm: 2 }, 'K')).toEqual([['Field goals', 2], ['Extra points', 2]])
    expect(of({ pts_allow: 10, pts_allow_7_13: 1, sack: 3, int: 1, def_td: 1 }, 'DEF')).toEqual([['Allowed', 4], ['Defense', 11]])
  })
  it('puts what no part says in one of its own, so that they add up', () => {
    const line = { rec: 2, rec_tgt: 2, rec_yd: 20, st_td: 1, fum_rec_td: 1, rush_yd: 3 }
    const parts = boxPoints(line, 'WR', scoring)
    expect(parts.at(-1)).toEqual({ label: 'Other', text: '', pts: 12.3 })
    expect(parts.reduce((a, p) => a + p.pts, 0)).toBeCloseTo(scoreStatLine(line, scoring))
  })
  it('adds up on the lines a week keeps, which leave out what the league does not score', () => {
    const raw = {
      7: { gp: 1, fga: 2, fgm: 2, fgm_lng: 38, fgm_30_39: 2, fgm_yds: 71, xpa: 1, xpm: 1 },
      8: { gp: 1, rec: 4, rec_tgt: 5, rec_yd: 50, bonus_rec_te: 4, rec_2pt: 1, rec_yar: 20 },
      DAL: { gp: 1, pts_allow: 10, pts_allow_7_13: 1, sack: 3 },
    }
    const { lines, pts } = weekActuals(raw, scoring)
    expect(of(lines[7]!, 'K')).toEqual([['Field goals', 6], ['Extra points', 1]])
    expect(of(lines[8]!, 'TE')).toEqual([['Receiving', 11]])
    expect(of(lines.DAL!, 'DEF')).toEqual([['Allowed', 4], ['Defense', 3]])
    expect(pts).toEqual({ 7: 7, 8: 11, DAL: 7 })
    expect(lines[7]).not.toHaveProperty('fgm_yds')
    expect(lines[8]).not.toHaveProperty('rec_yar')
  })
  it('is empty with nothing on the sheet', () => {
    expect(of({}, 'WR')).toEqual([])
    expect(boxPoints(null, 'WR', scoring)).toEqual([])
  })
})
